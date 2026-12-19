# Pictures of the simulated cameras

`frame-1.jpg` to `frame-7.jpg` are the loop that `SimulatorCameraStreamProvider` shows, one picture per snapshot interval.

They were drawn for this project: a script wrote each scene as an SVG made of rectangles, circles and polygons (a front
door, a rolling ball, the frame number) and `sharp` saved it as a 1280x720 JPEG with quality 78. They contain no photo, no
font and no third-party image.

To change the number of pictures, change `SIMULATOR_CAMERA_FRAME_COUNT` in `simulator.constants.ts` too. Keep it a prime
number, so that a viewer who refreshes at a fixed interval does not see the same picture every time.
