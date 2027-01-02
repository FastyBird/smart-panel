# Third-Party Notices

Smart Panel is licensed under the Apache License 2.0 (see `LICENSE.md`). The following components have their own terms.

## Buddy wake phrase qualification

- [Okay Nabu v2](apps/panel/native/wake_word/okay_nabu.tflite) by Kevin Ahrendt, copyright 2024–2026 Open Home Foundation.
  Unmodified [model and manifest](https://github.com/esphome/micro-wake-word-models/tree/40ff33f57f8fc6ad71a75ef085abbf742495b225/models/v2)
  under [Apache 2.0](apps/panel/native/wake_word/LICENSE). See the [upstream notice](apps/panel/native/wake_word/NOTICE).
- The separate test build downloads TensorFlow Lite Micro, FlatBuffers and the TensorFlow frontend from
  pymicro-features (Apache 2.0), including [KissFFT](apps/panel/native/wake_word/KISSFFT-LICENSE) (BSD 3-Clause).
  See the [component versions and distribution notes](docs/buddy-local-wake-word.md).
  The standard display packages contain no wake model or detector library.

## go2rtc

The installer downloads go2rtc separately. Docker and Raspberry Pi images include its licence next to the binary.

- Purpose: camera stream relay run by the cameras module
- Version: see `build/go2rtc/pin.env`
- Licence: MIT
- Copyright: Copyright (c) 2022 Alexey Khit
- Project: https://github.com/AlexxIT/go2rtc
- Licence text: https://github.com/AlexxIT/go2rtc/blob/master/LICENSE

```text
MIT License

Copyright (c) 2022 Alexey Khit

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
