import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
	plugins: [vue()],
	build: {
		lib: {
			entry: 'assets/index.ts',
			name: 'ExampleAdminExtension',
			formats: ['es'],
			fileName: () => 'index.js',
		},
		outDir: 'admin', // <— this matches manifest extensionEntry: "admin/index.js"
		emptyOutDir: true,
		rollupOptions: {
			// Shared with the admin: the form's Element Plus items then work with the admin's <secret-input>, the theme
			// applies, and the config schema is read by the admin's own Zod
			external: ['vue', 'vue-i18n', 'element-plus', 'zod'],
		},
	},
});
