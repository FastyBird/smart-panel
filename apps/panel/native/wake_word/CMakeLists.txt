# Standalone qualification build. No download or native library in normal panel builds.
cmake_minimum_required(VERSION 3.24)
project(buddy_wake_word LANGUAGES CXX)
include(FetchContent)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
set(CMAKE_CXX_VISIBILITY_PRESET hidden)
set(CMAKE_VISIBILITY_INLINES_HIDDEN ON)

# Embed exactly one known graph. No model file search or runtime downloads.
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS okay_nabu.tflite)
file(SHA256 "${CMAKE_CURRENT_SOURCE_DIR}/okay_nabu.tflite" model_sha)
if(NOT model_sha STREQUAL "0689abe1912a95a3318a0d8cb2e67bad0cbcfe3e24dd6e050c75debddfb6f891")
  message(FATAL_ERROR "Unexpected Okay Nabu v2 model")
endif()
file(READ "${CMAKE_CURRENT_SOURCE_DIR}/okay_nabu.tflite" model HEX)
string(REGEX REPLACE "(..)" "0x\\1," model "${model}")
file(WRITE "${CMAKE_CURRENT_BINARY_DIR}/model.inc" "${model}")

FetchContent_Declare(flatbuffers
  URL https://codeload.github.com/google/flatbuffers/tar.gz/refs/tags/v25.9.23
  URL_HASH SHA256=9102253214dea6ae10c2ac966ea1ed2155d22202390b532d1dea64935c518ada
  SOURCE_SUBDIR headers_only)
FetchContent_Declare(features
  URL https://files.pythonhosted.org/packages/39/46/328092b4df890385594cf3d3e6015da72d77f63c58d3057276ac2353e891/pymicro_features-2.0.2.tar.gz
  URL_HASH SHA256=0d0bed7843ec78b6ced82d1a2dcddeb4fe5df61b3af80a281d0868c8e279c727)
FetchContent_MakeAvailable(flatbuffers features)
set(TFLM_FLATBUFFERS_DIR "${flatbuffers_SOURCE_DIR}" CACHE PATH "")
FetchContent_Declare(tflm
  URL https://codeload.github.com/tensorflow/tflite-micro/tar.gz/0afb6241d6e1e08e2f09efc4db2ba9eda538794c
  URL_HASH SHA256=37daefc60c9c2ead36a32bfdbef55cb4a649a186621d7bbd4733dfc3219617a5)
FetchContent_MakeAvailable(tflm)

set(frontend "${features_SOURCE_DIR}/tensorflow/lite/experimental/microfrontend/lib")
set(sources fft fft_util filterbank filterbank_util frontend frontend_util kiss_fft_int16
    log_lut log_scale log_scale_util noise_reduction noise_reduction_util
    pcan_gain_control pcan_gain_control_util window window_util)
list(TRANSFORM sources PREPEND "${frontend}/")
list(TRANSFORM sources APPEND ".cc")
add_library(buddy_wake_word SHARED wake_word.cc ${sources})
target_include_directories(buddy_wake_word PRIVATE "${CMAKE_CURRENT_BINARY_DIR}"
    "${features_SOURCE_DIR}" "${features_SOURCE_DIR}/kissfft")
target_link_libraries(buddy_wake_word PRIVATE tflm::micro)
target_compile_options(buddy_wake_word PRIVATE -fno-rtti -fno-exceptions)
# Reject archives built for the wrong toolchain even when the ELF linker
# would otherwise allow unresolved interpreter functions in a shared object.
if(ANDROID OR CMAKE_SYSTEM_NAME STREQUAL "Linux")
  target_link_options(buddy_wake_word PRIVATE "LINKER:-z,defs")
endif()

file(COPY LICENSE NOTICE KISSFFT-LICENSE DESTINATION "${CMAKE_CURRENT_BINARY_DIR}")
