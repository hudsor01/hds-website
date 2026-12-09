/**
 * Regression test locking the reportError no-op (NOOP-02).
 *
 * TEST_ENV (tests/setup.ts) omits SENTRY_DSN, so reportError's `if (!env.SENTRY_DSN) return`
 * early-return fires before Sentry.captureException. The DSN gate exists because
 * captureException calls crypto.randomUUID() synchronously, which Next.js 16 Cache
 * Components forbid during prerender. This test asserts the no-op contract: no
 * Sentry.captureException call and no throw when SENTRY_DSN is unset.
 */
import { describe, expect, it, vi } from 'vitest'
import { reportError } from '@/lib/error-tracking'

const { captureException } = vi.hoisted(() => ({
	captureException: vi.fn(() => 'event-id')
}))

vi.mock('@sentry/nextjs', () => ({ captureException }))

describe('reportError (no-op when SENTRY_DSN unset)', () => {
	it('does not call Sentry.captureException and does not throw', () => {
		expect(() => reportError(new Error('boom'), { route: '/x' })).not.toThrow()
		expect(captureException).not.toHaveBeenCalled()
	})

	it('returns undefined for any error/tags shape', () => {
		expect(reportError('string-error', {})).toBeUndefined()
		expect(captureException).not.toHaveBeenCalled()
	})
})
