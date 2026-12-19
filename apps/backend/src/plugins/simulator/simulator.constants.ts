export const SIMULATOR_PLUGIN_NAME = 'simulator-plugin';
export const SIMULATOR_TYPE = 'simulator';
export const SIMULATOR_PLUGIN_PREFIX = 'simulator';

export const SIMULATOR_PLUGIN_API_TAG_NAME = 'Simulator plugin';
export const SIMULATOR_PLUGIN_API_TAG_DESCRIPTION = 'Plugin for creating simulated devices for testing';

// Simulated cameras show a loop of bundled pictures (`frames/`), one per snapshot interval. The count is a prime number,
// so that a viewer who refreshes every 10 or 30 seconds does not land on the same picture each time.
export const SIMULATOR_CAMERA_FRAME_COUNT = 7;
export const SIMULATOR_CAMERA_FRAME_INTERVAL_MS = 2000;
