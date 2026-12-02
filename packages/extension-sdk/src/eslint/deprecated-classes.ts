/*
 * Classes of the admin's old theme and their design system replacements (docs/admin-ui-design-spec.md, section 3).
 * The admin keeps them working as UnoCSS aliases (apps/admin/uno.theme.ts) until every file is updated; the
 * `no-deprecated-classes` rule reports each use with its replacement.
 */
export const DEPRECATED_CLASSES: Record<string, string> = {
	'bg-brand-primary': 'bg-brand',
	'fill-brand-primary': 'fill-brand',
	'bg-menu-background': 'bg-[var(--fb-sidebar-bg)]',
	'text-gray-900': 'text-default',
	'text-gray-700': 'text-regular',
	'text-gray-500': 'text-secondary',
	'text-gray-400': 'text-muted',
	'bg-gray-50': 'bg-fill-light',
	'bg-gray-100': 'bg-fill',
	'border-gray-200': 'border-light',
	'border-gray-300': 'border-default',
	'bg-primary/10': 'bg-primary-soft',
	'bg-primary/5': 'bg-primary-soft', // 11 uses: Buddy setup wizard, onboarding Integrations step
	'border-primary/20': 'border-primary-soft',
};
