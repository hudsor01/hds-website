// Vitest setup, run before every test file. Each file has its own module
// graph, so these mocks are the baseline a file starts from; a file's own
// vi.mock of the same module replaces them for that file only.
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, beforeEach, vi } from 'vitest'

// One shared env object. Tests flip values on it through
// globalThis.__TEST_ENV instead of re-mocking @/env, so every module that
// already imported `env` sees the change.
const { TEST_ENV } = vi.hoisted(() => {
	const TEST_ENV: Record<string, unknown> = {
		NODE_ENV: 'test',
		CSRF_SECRET: 'test-csrf-secret-for-testing-only-32chars',
		RESEND_API_KEY: 'test-resend-key',
		NEXT_PUBLIC_GA_MEASUREMENT_ID: 'test-ga-id',
		npm_package_version: '1.0.0',
		BASE_URL: 'http://localhost:3000',
		NEXT_PUBLIC_BASE_URL: 'http://localhost:3000',
		ADMIN_SECRET: 'test-admin-secret-that-is-32-chars!!',
		CRON_SECRET: 'test-cron-secret-that-is-32-chars!!'
	}
	;(globalThis as { __TEST_ENV?: Record<string, unknown> }).__TEST_ENV =
		TEST_ENV
	return { TEST_ENV }
})

vi.mock('@/env', () => ({ env: TEST_ENV }))

// `server-only` throws on import by design; server modules are imported
// directly in tests.
vi.mock('server-only', () => ({}))

// cacheLife() and cacheTag() need the Next bundler; the data functions still
// run uncached.
vi.mock('next/cache', () => ({
	cacheLife: () => {},
	cacheTag: () => {},
	updateTag: () => {},
	revalidateTag: () => {},
	revalidatePath: () => {}
}))

// Route handlers are called directly, with no Next request scope, so after()
// and connection() would throw.
vi.mock('next/server', async importOriginal => ({
	...(await importOriginal<typeof import('next/server')>()),
	after: () => {},
	connection: () => Promise.resolve()
}))

vi.mock('@/lib/logger', () => {
	const instance = {
		debug: vi.fn(),
		info: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
		setContext: vi.fn()
	}

	return {
		logger: instance,
		createServerLogger: () => instance
	}
})

;(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const OK_RESPONSE = {
	ok: true,
	status: 200,
	statusText: 'OK',
	headers: new Headers(),
	redirected: false,
	type: 'basic',
	url: '',
	json: () => Promise.resolve({}),
	text: () => Promise.resolve(''),
	arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
	blob: () => Promise.resolve(new Blob()),
	formData: () => Promise.resolve(new FormData())
} as unknown as Response

beforeEach(() => {
	// No test reaches the network; unstubGlobals restores the real fetch
	vi.stubGlobal(
		'fetch',
		vi.fn(() => Promise.resolve(OK_RESPONSE))
	)
})

afterEach(() => {
	cleanup()
})
