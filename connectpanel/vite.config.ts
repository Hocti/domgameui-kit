/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { vitestBase } from '@mono/configs/vitest.base';
import repo from './package.json' with { type: 'json' };

const compiled = new Date().toUTCString().replace(/GMT/g, 'UTC');
const banner = `/*!
 * ${repo.name} - v${repo.version}
 * By ${repo.author}
 * Compiled ${compiled}
 *
 * ${repo.name} is licensed under the MIT license.
 * http://www.opensource.org/licenses/mit-license
 */`;

export default defineConfig(({ mode }) => {
	if (mode === 'test' || process.env.VITEST) {
		return { test: vitestBase };
	}

	return {
		build: {
			lib: {
				entry: 'src/index.ts',
				name: 'ConnectPanel',
				formats: ['es', 'iife'],
				fileName: (format) => (format === 'es' ? repo.module : repo.unpkg).replace(/^\.\/dist\//, ''),
			},
			rollupOptions: {
				external: ['controlwrap', 'domgameui', 'lit-html'],
				output: {
					banner: () => banner,
					globals: { controlwrap: 'Controlwrap', domgameui: 'DomGameUI', 'lit-html': 'litHtml' },
				},
			},
			sourcemap: true,
			emptyOutDir: true,
		},
	};
});
