import { computed } from 'vue';

import { breakpointsBootstrapV5, useBreakpoints as vueUseBreakpoints } from '@vueuse/core';

import type { IUseBreakpoints } from './types';
import { tabletOrWider } from './useSizeClass';

const breakpoints = vueUseBreakpoints(breakpointsBootstrapV5);

// VueUse's breakpoint properties are getters that start a new media-query listener on every read, so each one is
// read once here and the computed values below only read these refs
const { xs, sm, lg, xl, xxl } = breakpoints;

// `md` is the shell's own tablet breakpoint (720 px instead of Bootstrap's 768 px), so code that still asks
// `isMDDevice` switches between the phone and the tablet layout together with the shell (spec section 6). It reads
// the shell's media-query ref instead of a listener of its own: two listeners on one query fire one after the other,
// and a render in between saw the tablet here while the shell still showed the phone app bar
const md = tabletOrWider;

export const useBreakpoints = (): IUseBreakpoints => {
	const isXSDevice = computed<boolean>((): boolean => xs.value);
	const isSMDevice = computed<boolean>((): boolean => sm.value);
	const isMDDevice = computed<boolean>((): boolean => md.value);
	const isLGDevice = computed<boolean>((): boolean => lg.value);
	const isXLDevice = computed<boolean>((): boolean => xl.value);
	const isXXLDevice = computed<boolean>((): boolean => xxl.value);

	return {
		isXSDevice,
		isSMDevice,
		isMDDevice,
		isLGDevice,
		isXLDevice,
		isXXLDevice,
	};
};
