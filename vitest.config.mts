import { defineConfig } from 'vitest/config'

// Unit tests run on Node, the runtime Next.js uses everywhere else. Each test
// file gets its own module graph, so a vi.mock in one file never reaches
// another.
export default defineConfig({
	resolve: { tsconfigPaths: true },
	test: {
		environment: 'happy-dom',
		include: ['tests/**/*.test.{ts,tsx}'],
		setupFiles: ['./tests/setup.ts'],
		// Fresh call history and real spied methods before every test
		clearMocks: true,
		restoreMocks: true,
		unstubGlobals: true,
		unstubEnvs: true,
		coverage: {
			provider: 'v8',
			include: ['src/**/*.{ts,tsx}'],
			reporter: ['text', 'lcov'],
			reportsDirectory: './coverage'
		}
	}
})
