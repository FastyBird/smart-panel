import { computed } from 'vue';

import { useMediaQuery, useBreakpoints as vueUseBreakpoints } from '@vueuse/core';

import { SIZE_CLASS_BREAKPOINTS } from '../common.constants';

import type { IUseSizeClass, SizeClass } from './types';

const breakpoints = vueUseBreakpoints(SIZE_CLASS_BREAKPOINTS);

// VueUse's breakpoint properties are getters that start a new media-query listener on every read: read each once
const { tp, tl, dt, wd } = breakpoints;

/**
 * True from the tablet size class (720 px) up, the width where the shell swaps the phone app bar for the sidebar and
 * the top bar. `useBreakpoints().isMDDevice` reads this same ref, so code that asks it flips in the same render as the
 * shell. With a media-query listener of its own it could flip a render earlier, and the breadcrumbs then teleported into
 * a top bar the shell had not rendered yet (#1822).
 */
export const tabletOrWider = tp;

// Touch screens get larger controls (section 6); a mouse next to a touch screen keeps the default size
const coarsePointer = useMediaQuery('(pointer: coarse)');

export const useSizeClass = (): IUseSizeClass => {
	const sizeClass = computed<SizeClass>((): SizeClass => {
		if (wd.value) {
			return 'wd';
		}

		if (dt.value) {
			return 'dt';
		}

		if (tl.value) {
			return 'tl';
		}

		if (tp.value) {
			return 'tp';
		}

		return 'phone';
	});

	return {
		sizeClass,
		isPhone: computed<boolean>((): boolean => sizeClass.value === 'phone'),
		isTabletPortrait: computed<boolean>((): boolean => sizeClass.value === 'tp'),
		isTabletLandscape: computed<boolean>((): boolean => sizeClass.value === 'tl'),
		isDesktop: computed<boolean>((): boolean => sizeClass.value === 'dt' || sizeClass.value === 'wd'),
		isTouch: computed<boolean>((): boolean => coarsePointer.value),
	};
};
