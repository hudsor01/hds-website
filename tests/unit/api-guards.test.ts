// @vitest-environment node
/**
 * Tests for src/lib/api/guards.ts and the underlying isSameOriginRequest
 * helper. The wrapper composes three checks (origin → CSRF → rate-limit);
 * we exercise each gate in isolation and confirm the SAFE-method
 * passthrough path.
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { withMutationGuards } from '@/lib/api/guards'
import { createServerLogger } from '@/lib/logger'
import { isSameOriginRequest } from '@/lib/request'

const { ALLOWED_BASE, limiter } = vi.hoisted(() => ({
	ALLOWED_BASE: 'https://hudsondigitalsolutions.com',
	limiter: { allow: true }
}))

vi.mock('@/env', () => ({
	env: {
		NODE_ENV: 'test',
		BASE_URL: ALLOWED_BASE,
		CSRF_SECRET: 'test-csrf-secret-for-testing-only-32chars'
	}
}))

vi.mock('@/lib/rate-limiter', async importOriginal => ({
	...(await importOriginal<typeof import('@/lib/rate-limiter')>()),
	getUnifiedRateLimiter: () => ({
		checkLimit: vi.fn(async () => limiter.allow)
	})
}))

beforeEach(() => {
	limiter.allow = true
})

function makeRequest(
	method: string,
	headers: Record<string, string> = {}
): NextRequest {
	return new NextRequest('http://localhost/api/protected', {
		method,
		headers
	})
}

describe('isSameOriginRequest', () => {
	it('passes safe methods through regardless of Origin header', () => {
		expect(isSameOriginRequest(makeRequest('GET'))).toBe(true)
		expect(isSameOriginRequest(makeRequest('HEAD'))).toBe(true)
		expect(isSameOriginRequest(makeRequest('OPTIONS'))).toBe(true)
	})

	it('accepts a POST whose Origin matches BASE_URL host', () => {
		expect(
			isSameOriginRequest(makeRequest('POST', { origin: ALLOWED_BASE }))
		).toBe(true)
	})

	it('rejects a POST with a foreign Origin', () => {
		expect(
			isSameOriginRequest(makeRequest('POST', { origin: 'https://evil.com' }))
		).toBe(false)
	})

	it('falls back to Referer when Origin is omitted', () => {
		expect(
			isSameOriginRequest(
				makeRequest('POST', { referer: `${ALLOWED_BASE}/contact` })
			)
		).toBe(true)
		expect(
			isSameOriginRequest(
				makeRequest('POST', { referer: 'https://attacker.example/' })
			)
		).toBe(false)
	})

	it('rejects a POST with neither Origin nor Referer', () => {
		expect(isSameOriginRequest(makeRequest('POST'))).toBe(false)
	})

	it('rejects a POST with a malformed Origin header', () => {
		expect(
			isSameOriginRequest(makeRequest('POST', { origin: 'not a url' }))
		).toBe(false)
	})
})

// withMutationGuards is exercised end-to-end by the per-route tests
// (newsletter-unsubscribe-route.test.ts asserts 403 on missing CSRF;
// api-routes.test.ts covers the happy path).
describe('withMutationGuards rate-limit logging', () => {
	beforeEach(() => {
		limiter.allow = false
	})

	const handler = vi.fn(async () => new Response(null, { status: 204 }))

	function beacon(): NextRequest {
		return makeRequest('POST', { origin: ALLOWED_BASE })
	}

	it('warns on a 429 from a mutation endpoint by default', async () => {
		const log = createServerLogger()
		const guarded = withMutationGuards(handler, { csrf: false })

		const res = await guarded(beacon())

		expect(res.status).toBe(429)
		expect(handler).not.toHaveBeenCalled()
		expect(log.warn).toHaveBeenCalledWith(
			'Rate limit exceeded for api',
			expect.objectContaining({ path: '/api/protected' })
		)
		expect(log.debug).not.toHaveBeenCalled()
	})

	it("logs a telemetry 429 at debug when rateLimitLogLevel is 'debug'", async () => {
		const log = createServerLogger()
		const guarded = withMutationGuards(handler, {
			csrf: false,
			rateLimitLogLevel: 'debug'
		})

		const res = await guarded(beacon())

		expect(res.status).toBe(429)
		expect(handler).not.toHaveBeenCalled()
		expect(log.debug).toHaveBeenCalledWith(
			'Rate limit exceeded for api',
			expect.objectContaining({ path: '/api/protected' })
		)
		expect(log.warn).not.toHaveBeenCalled()
	})
})
