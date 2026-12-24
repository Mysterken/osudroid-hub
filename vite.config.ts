import { mdsvex } from 'mdsvex';
import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		mdsvex({ extensions: ['.svx', '.md'] }),
		sveltekit({
			preprocess: [vitePreprocess()],
			adapter: adapter()
		}),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['url', 'cookie', 'baseLocale']
		})
	],
	test: {
		// Tests must never read or write the deployment's own medal data
		env: { MEDALS_FILE: 'data/medals/none-in-tests.json', MEDALS_DB: ':memory:' }
	},
	ssr: {
		external: ['@resvg/resvg-js', 'sharp']
	}
});
