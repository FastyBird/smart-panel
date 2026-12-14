import { type Ref, ref } from 'vue';

import { describe, expect, it, vi } from 'vitest';

import { useBreakpoints } from './useBreakpoints';
import { tabletOrWider } from './useSizeClass';

// The shell's tablet breakpoint, as `useSizeClass` reads it
vi.mock('./useSizeClass', async () => {
	const { ref: vueRef } = await import('vue');

	return { tabletOrWider: vueRef(true) };
});

vi.mock('@vueuse/core', () => ({
	useBreakpoints: vi.fn(() => ({
		xs: ref(false),
		sm: ref(false),
		md: ref(false), // Bootstrap's own md, which isMDDevice must not follow
		lg: ref(false),
		xl: ref(false),
		xxl: ref(false),
	})),
	breakpointsBootstrapV5: {},
}));

describe('useBreakpoints', () => {
	it('returns correct computed values based on breakpoints', () => {
		const breakpoints = useBreakpoints();

		expect(breakpoints.isXSDevice.value).toBe(false);
		expect(breakpoints.isSMDevice.value).toBe(false);
		expect(breakpoints.isMDDevice.value).toBe(true);
		expect(breakpoints.isLGDevice.value).toBe(false);
		expect(breakpoints.isXLDevice.value).toBe(false);
		expect(breakpoints.isXXLDevice.value).toBe(false);
	});
});

describe('useBreakpoints md boundary', () => {
	// Two media-query listeners on one width fire one after the other: a render in between saw the tablet here while
	// the shell still showed the phone app bar, and the breadcrumbs teleported into a top bar that was not there (#1822)
	it('flips md with the shell size class, from the same media-query ref', () => {
		const { isMDDevice } = useBreakpoints();
		// The mock hands out a writable ref; the real one is the read-only media-query ref
		const width = tabletOrWider as unknown as Ref<boolean>;

		width.value = false;

		expect(isMDDevice.value).toBe(false);

		width.value = true;

		expect(isMDDevice.value).toBe(true);
	});
});
