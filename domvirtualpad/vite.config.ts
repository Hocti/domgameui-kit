/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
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

export default defineConfig(({ command, mode }) => {
	if (mode === 'test' || process.env.VITEST) {
		return { test: vitestBase };
	}

	if (command === 'build') {
		return {
			build: {
				lib: {
					entry: 'src/index.ts',
					name: 'DomVirtualPad',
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
	}

	return {
		root: 'demo',
		server: { https: {}, port: 5177, host: true },
		plugins: [basicSsl()],
		optimizeDeps: { exclude: ['controlwrap', 'domgameui', 'domvirtualpad'] },
	};
});
