/**
 * Test Utilities
 * Shared mocking and setup utilities for test isolation
 */

import { vi } from 'vitest'

/**
 * Rate limiter singleton stub: every check passes.
 */
function createMockRateLimiter() {
	return {
		checkLimit: vi.fn().mockResolvedValue(true),
		getLimitInfo: vi
			.fn()
			.mockResolvedValue({ remaining: 10, isLimited: false }),
		destroy: vi.fn()
	}
}

/**
 * Rate limit configurations matching the real module. Must mirror every
 * key in src/lib/rate-limiter.ts::RATE_LIMIT_CONFIGS — the mock class
 * uses `keyof typeof MOCK_RATE_LIMIT_CONFIGS` as its limit-type
 * constraint, so a missing key here would silently fall through to the
 * `default` profile if the real-module mock is ever bypassed.
 */
const MOCK_RATE_LIMIT_CONFIGS = {
	default: { windowMs: 60 * 1000, maxRequests: 100 },
	api: { windowMs: 60 * 1000, maxRequests: 60 },
	contactForm: { windowMs: 15 * 60 * 1000, maxRequests: 3 },
	contactFormApi: { windowMs: 60 * 1000, maxRequests: 5 },
	newsletter: { windowMs: 60 * 1000, maxRequests: 3 },
	readOnlyApi: { windowMs: 60 * 1000, maxRequests: 100 },
	pagespeedApi: { windowMs: 60 * 1000, maxRequests: 30 }
} as const

/**
 * Mock UnifiedRateLimiter class for testing
 * Implements actual rate limiting logic to support tests that verify limits
 */
function createMockUnifiedRateLimiterClass() {
	return class MockUnifiedRateLimiter {
		store = new Map<string, { count: number; resetTime: number }>()
		cleanupInterval: ReturnType<typeof setInterval> | null = null

		private buildKey(
			identifier: string,
			limitType: keyof typeof MOCK_RATE_LIMIT_CONFIGS
		): string {
			return `${limitType}:${identifier}`
		}

		async checkLimit(
			identifier: string,
			limitType: keyof typeof MOCK_RATE_LIMIT_CONFIGS = 'default'
		): Promise<boolean> {
			const config = MOCK_RATE_LIMIT_CONFIGS[limitType]
			const key = this.buildKey(identifier, limitType)
			const now = Date.now()
			const entry = this.store.get(key)

			if (!entry || now > entry.resetTime) {
				this.store.set(key, {
					count: 1,
					resetTime: now + config.windowMs
				})
				return true
			}

			if (entry.count >= config.maxRequests) {
				return false
			}

			entry.count++
			this.store.set(key, entry)
			return true
		}

		async getLimitInfo(
			identifier: string,
			limitType: keyof typeof MOCK_RATE_LIMIT_CONFIGS = 'default'
		): Promise<{
			remaining: number
			resetTime: number
			isLimited: boolean
		}> {
			const config = MOCK_RATE_LIMIT_CONFIGS[limitType]
			const key = this.buildKey(identifier, limitType)
			const now = Date.now()
			const entry = this.store.get(key)

			if (!entry || now > entry.resetTime) {
				return {
					remaining: config.maxRequests,
					resetTime: now + config.windowMs,
					isLimited: false
				}
			}

			const remaining = Math.max(0, config.maxRequests - entry.count)
			return {
				remaining,
				resetTime: entry.resetTime,
				isLimited: entry.count >= config.maxRequests
			}
		}

		destroy(): void {
			if (this.cleanupInterval) {
				clearInterval(this.cleanupInterval)
				this.cleanupInterval = null
			}
			this.store.clear()
		}
	}
}

/**
 * Mock getClientIp function that mirrors the real implementation
 * (src/lib/request.ts). Trusts x-real-ip first, then the rightmost
 * x-forwarded-for entry — leftmost is attacker-controlled on Vercel.
 */
function createMockGetClientIp() {
	return (request: {
		headers: { get: (name: string) => string | null }
	}): string => {
		const realIp = request.headers.get('x-real-ip')
		if (realIp?.trim()) {
			return realIp.trim()
		}

		const xff = request.headers.get('x-forwarded-for')
		if (xff) {
			const parts = xff
				.split(',')
				.map(p => p.trim())
				.filter(Boolean)
			const lastIp = parts.at(-1)
			if (lastIp) {
				return lastIp
			}
		}

		return '127.0.0.1'
	}
}

/**
 * The @/lib/rate-limiter module as API route tests see it: every request is
 * allowed through the singleton, while the class keeps real limiting logic.
 * Use it as a vi.mock factory:
 * `vi.mock('@/lib/rate-limiter', async () => (await import('../test-utils')).mockRateLimiterModule())`
 */
export function mockRateLimiterModule() {
	const mockRateLimiter = createMockRateLimiter()
	return {
		UnifiedRateLimiter: createMockUnifiedRateLimiterClass(),
		unifiedRateLimiter: mockRateLimiter,
		getUnifiedRateLimiter: () => mockRateLimiter,
		getClientIp: createMockGetClientIp(),
		RATE_LIMIT_CONFIGS: MOCK_RATE_LIMIT_CONFIGS
	}
}

/**
 * Mock the common API route dependencies for modules imported after this
 * call. @/env is not mocked here: tests/setup.ts provides the shared env
 * object (globalThis.__TEST_ENV) that tests mutate.
 */
export function setupApiMocks() {
	vi.doMock('@/lib/rate-limiter', () => mockRateLimiterModule())

	vi.doMock('@/lib/security-headers', () => ({
		applySecurityHeaders: (response: Response) => response
	}))

	// Bypass mutation guards (origin + CSRF + rate limit) in unit tests so
	// handler-level behavior can be exercised without staging a CSRF token
	// and a same-origin request envelope.
	vi.doMock('@/lib/api/guards', () => ({
		withMutationGuards: (
			handler: (req: import('next/server').NextRequest) => Promise<Response>
		) => handler
	}))

	vi.doMock('@/lib/resend-client', () => ({
		isResendConfigured: vi.fn().mockReturnValue(true),
		getResendClient: vi.fn(() => ({
			emails: {
				send: vi.fn().mockResolvedValue({ data: { id: 'test-email-id' } })
			}
		}))
	}))
}

type NextNavigation = typeof import('next/navigation')

/**
 * Mock next/navigation for the modules a file imports after this call: the
 * real exports, client hooks stubbed for a test render, then `overrides`.
 */
export function mockNextNavigation(overrides: Partial<NextNavigation> = {}) {
	vi.doMock('next/navigation', async () => ({
		...(await vi.importActual<NextNavigation>('next/navigation')),
		useRouter: () => ({
			push: vi.fn(),
			replace: vi.fn(),
			prefetch: vi.fn(),
			refresh: vi.fn(),
			back: vi.fn(),
			forward: vi.fn()
		}),
		usePathname: () => '/',
		useSearchParams: () => new URLSearchParams(),
		...overrides
	}))
}

/**
 * Setup common mocks for component tests with Next.js
 * Call this in beforeEach hooks
 */
export function setupNextMocks() {
	// Don't mock next/link - use the real implementation
	// React 19 changed element internals, making element mocks fragile
	// Real next/link works perfectly in tests and uses native history API
	// See: https://github.com/vercel/next.js/discussions/48110

	mockNextNavigation()

	vi.doMock('next/dynamic', () => ({
		default: <P = Record<string, never>>(
			_loader:
				| (() => Promise<React.ComponentType<P>>)
				| Promise<React.ComponentType<P>>
		): React.ComponentType<P> => {
			// For testing, just return a mock component that renders null
			// This is sufficient for component tests that use dynamic imports
			return (() => null) as React.ComponentType<P>
		}
	}))
}
