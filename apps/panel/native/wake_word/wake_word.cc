// Fixed 16 kHz mono PCM16LE ABI, one independent interpreter per recording.
// Feature and quantization parameters match the ESPHome microWakeWord v2 frontend.
#include <algorithm>
#include <cstdint>
#include <new>
#include <numeric>
#include <optional>

#include "tensorflow/lite/experimental/microfrontend/lib/frontend_util.h"
#include "tensorflow/lite/micro/micro_interpreter.h"
#include "tensorflow/lite/micro/micro_mutable_op_resolver.h"
#include "tensorflow/lite/micro/micro_resource_variable.h"

namespace {
alignas(16) constexpr uint8_t model[] = {
#include "model.inc"
};

struct Detector {
  alignas(16) uint8_t arena[64 * 1024]{};
  tflite::MicroMutableOpResolver<13> ops;
  std::optional<tflite::MicroInterpreter> interpreter;
  FrontendState frontend{};
  bool initialized = false;
  int16_t samples[160]{};
  int stride = 0;
  int scores[5]{};
  int next = 0;

  bool load() {
    FrontendConfig config;
    FrontendFillConfigWithDefaults(&config);
    config.window.size_ms = 30;
    config.window.step_size_ms = 10;
    config.filterbank.num_channels = 40;
    config.pcan_gain_control.enable_pcan = 1;
    initialized = FrontendPopulateState(&config, &frontend, 16000);
    if (!initialized) return false;

    const auto* graph = tflite::GetModel(model);
    if (graph->version() != TFLITE_SCHEMA_VERSION ||
        ops.AddCallOnce() != kTfLiteOk || ops.AddVarHandle() != kTfLiteOk ||
        ops.AddReadVariable() != kTfLiteOk || ops.AddAssignVariable() != kTfLiteOk ||
        ops.AddReshape() != kTfLiteOk || ops.AddConcatenation() != kTfLiteOk ||
        ops.AddStridedSlice() != kTfLiteOk || ops.AddConv2D() != kTfLiteOk ||
        ops.AddDepthwiseConv2D() != kTfLiteOk || ops.AddSplitV() != kTfLiteOk ||
        ops.AddFullyConnected() != kTfLiteOk || ops.AddLogistic() != kTfLiteOk ||
        ops.AddQuantize() != kTfLiteOk) return false;

    auto* allocator = tflite::MicroAllocator::Create(arena, sizeof arena);
    if (!allocator) return false;
    auto* variables = tflite::MicroResourceVariables::Create(allocator, 20);
    if (!variables) return false;
    interpreter.emplace(graph, ops, allocator, variables);
    if (interpreter->AllocateTensors() != kTfLiteOk ||
        interpreter->inputs_size() != 1 || interpreter->outputs_size() != 1) return false;
    const auto* input = interpreter->input(0);
    const auto* output = interpreter->output(0);
    return input && input->type == kTfLiteInt8 && input->bytes == 120 &&
           input->dims->size == 3 && input->dims->data[0] == 1 &&
           input->dims->data[1] == 3 && input->dims->data[2] == 40 &&
           output && output->type == kTfLiteUInt8 && output->bytes == 1;
  }

  int step() {
    size_t read = 0;
    const auto features = FrontendProcessSamples(&frontend, samples, 160, &read);
    if (read != 160) return -1;
    if (features.size == 0) return 0;  // Initial 30 ms window.
    if (features.size != 40) return -1;

    auto* row = interpreter->input(0)->data.int8 + (stride * 40);
    for (int i = 0; i < 40; ++i) {
      // Quantize the training range [0, 25.6 * 26] to signed int8.
      const int scaled = (features.values[i] * 256 + 333) / 666;
      row[i] = static_cast<int8_t>(std::min(scaled, 255) - 128);
    }
    if (++stride != 3) return 0;
    stride = 0;
    if (interpreter->Invoke() != kTfLiteOk) return -1;
    scores[next] = interpreter->output(0)->data.uint8[0];
    next = (next + 1) % 5;
    // Okay Nabu v2 manifest: mean probability over five predictions > 0.97.
    const int sum = std::accumulate(scores, scores + 5, 0);
    return sum * 100 > 97 * 255 * 5 ? 1 : 0;
  }

  ~Detector() {
    if (initialized) FrontendReset(&frontend);
    FrontendFreeStateContents(&frontend);
    interpreter.reset();
    // Do not keep PCM or streaming state between listeners.
    for (volatile auto& sample : samples) sample = 0;
    for (volatile auto& byte : arena) byte = 0;
  }
};
}  // namespace

// The symbol names bind the phrase, exact model revision and frame contract.
#define EXPORT extern "C" __attribute__((visibility("default")))

EXPORT void* fb_okay_nabu_v2_create() {
  auto* detector = new (std::nothrow) Detector();
  if (detector && detector->load()) return detector;
  delete detector;
  return nullptr;
}

EXPORT uint8_t* fb_okay_nabu_v2_pcm(void* handle) {
  return reinterpret_cast<uint8_t*>(static_cast<Detector*>(handle)->samples);
}

EXPORT int32_t fb_okay_nabu_v2_step(void* handle) {
  return static_cast<Detector*>(handle)->step();
}

EXPORT void fb_okay_nabu_v2_destroy(void* handle) {
  delete static_cast<Detector*>(handle);
}
