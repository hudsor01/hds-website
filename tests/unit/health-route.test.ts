/**
 * Health Check API Route Unit Tests
 * Tests for src/app/api/health/route.ts
 *
 * Verifies the response shape on success, 503 on DB failure, and the
 * admin-auth gate. Uses the real `@/lib/auth/admin` module driven by
 * TEST_ENV (set in tests/setup.ts and mutated here).
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/health/route'

const { mockExecute } = vi.hoisted(() => ({ mockExecute: vi.fn() }))

vi.mock('@/lib/db', () => ({ db: { execute: mockExecute } }))

const testEnv = (
	globalThis as unknown as { __TEST_ENV: Record<string, unknown> }
).__TEST_ENV

const ADMIN_SECRET = 'test-admin-secret-that-is-32-chars!!'

function authedRequest() {
	return new NextRequest('http://localhost/api/health', {
		headers: { authorization: `Bearer ${ADMIN_SECRET}` }
	})
}

describe('GET /api/health', () => {
	const originalVersion = testEnv.npm_package_version

	beforeEach(() => {
		testEnv.npm_package_version = '2.5.0'
		mockExecute.mockResolvedValue([{ '?column?': 1 }])
		return () => {
			testEnv.npm_package_version = originalVersion
		}
	})

	it('returns 200 with correct shape when database is reachable', async () => {
		const response = await GET(authedRequest())
		const data = await response.json()

		expect(response.status).toBe(200)
		expect(data.status).toBe('ok')
		expect(data.database).toBe('ok')
		expect(typeof data.timestamp).toBe('string')
		expect(typeof data.latency_ms).toBe('number')
		expect(data.latency_ms).toBeGreaterThanOrEqual(0)
		expect(typeof data.version).toBe('string')
	})

	it('timestamp in success response is a valid ISO 8601 string', async () => {
		const response = await GET(authedRequest())
		const data = await response.json()

		const parsed = new Date(data.timestamp)
		expect(parsed.toISOString()).toBe(data.timestamp)
	})

	it('returns 503 with error shape when database throws', async () => {
		mockExecute.mockRejectedValue(new Error('connection refused'))

		const response = await GET(authedRequest())
		const data = await response.json()

		expect(response.status).toBe(503)
		expect(data.status).toBe('error')
		expect(data.database).toBe('error')
		expect(typeof data.timestamp).toBe('string')
		expect(data.latency_ms).toBeUndefined()
	})

	it('error response timestamp is a valid ISO 8601 string', async () => {
		mockExecute.mockRejectedValue(new Error('timeout'))

		const response = await GET(authedRequest())
		const data = await response.json()

		const parsed = new Date(data.timestamp)
		expect(parsed.toISOString()).toBe(data.timestamp)
	})

	it('rejects requests without valid admin auth', async () => {
		// Real admin.ts: env.ADMIN_SECRET is set; a wrong Bearer is a 401
		const unauthedRequest = new NextRequest('http://localhost/api/health', {
			headers: { authorization: 'Bearer completely-wrong-token' }
		})
		const response = await GET(unauthedRequest)
		expect(response.status).toBe(401)
	})
})
