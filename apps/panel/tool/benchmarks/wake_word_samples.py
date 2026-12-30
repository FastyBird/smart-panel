"""Generate disposable, offline, 16 kHz PCM16LE test inputs with Python 3.12.

Only synthetic text and seeded noise. No capture, audio output or network.
Run in a fresh process for a reproducible eSpeak NG intonation sequence.
"""
import audioop
import ctypes
import os
from pathlib import Path
import random
import sys

import espeakng_loader


def generate(directory):
    directory.mkdir(mode=0o700)
    lib = espeakng_loader.load_library()
    # AUDIO_OUTPUT_SYNCHRONOUS returns samples through a callback only.
    rate = lib.espeak_Initialize(2, 0, os.fsencode(espeakng_loader.get_data_path()), 0)
    if rate <= 0 or sys.byteorder != "little":
        raise RuntimeError("Need a working eSpeak NG library and a little-endian host")
    pcm = bytearray()

    @ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_void_p, ctypes.c_int, ctypes.c_void_p)
    def collect(samples, count, events):
        if samples and count:
            pcm.extend(ctypes.string_at(samples, count * 2))
        return 0

    lib.espeak_SetSynthCallback(collect)

    def speech(text, voice, speed, rms):
        pcm.clear()
        if (lib.espeak_SetVoiceByName(voice.encode()) or
                lib.espeak_SetParameter(1, speed, 0) or
                lib.espeak_Synth(text.encode(), len(text) + 1, 0, 1, 0, 1, None, None)):
            raise RuntimeError("Synthesis failed")
        raw = audioop.ratecv(pcm, 2, 1, rate, 16000, None)[0]
        return audioop.mul(raw, 2, rms / audioop.rms(raw, 2))

    voices = ["en-us", "en", "en-us+f3"]
    distractors = ["Hey panel", "Hello world", "Okay thank you", "Open the window", "Go back home"]
    for index, voice in enumerate(voices):
        for speed, other in zip(range(120, 201, 20), distractors):
            positive = speech("Okay Nabu", voice, speed, 2400)
            negative = speech(other, voice, speed, 5300)
            if audioop.rms(negative, 2) <= audioop.rms(positive, 2):
                raise RuntimeError("Distractor must be louder")
            for name, utterance in [("wake", positive), ("other", negative)]:
                (directory / f"{name}-{index}-{speed}.pcm").write_bytes(
                    bytes(32000) + utterance + bytes(32000)
                )

    (directory / "command.pcm").write_bytes(speech("Turn off the lights", "en-us", 160, 3200))
    # A speech-only television proxy with changing speakers and a low noise bed.
    program = bytearray()
    for i in range(24):
        line = ["Coming up next, the evening news.", "Cloudy skies are expected tomorrow.",
                "Welcome back. Let us look at the scores.", "Over to our reporter at the station."][i % 4]
        program.extend(speech(line, voices[i % 3], 175, 3800))
        program.extend(bytes(6400))
    noise = audioop.mul(random.Random(2084).randbytes(len(program)), 2, 0.015)
    (directory / "news.pcm").write_bytes(audioop.add(program, noise, 2))


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
