/**
 * Process Emails API Route Unit Tests
 * Tests for src/app/api/process-emails/route.ts
 *
 * Covers authentication (missing header, wrong token, 503 when env not set)
 * and verifies that processEmailsEndpoint is called on an authorized request.
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/process-emails/route'

const { mockProcessEmailsEndpoint } = vi.hoisted(() => ({
	mockProcessEmailsEndpoint: vi.fn()
}))

vi.mock('@/lib/scheduled-emails', () => ({
	processEmailsEndpoint: mockProcessEmailsEndpoint
}))

const testEnv = (
	globalThis as unknown as { __TEST_ENV: Record<string, unknown> }
).__TEST_ENV

const VALID_CRON_SECRET = 'test-cron-secret-that-is-32-chars!!'

function makeRequest(authHeader?: string): NextRequest {
	const headers: Record<string, string> = {}
	if (authHeader !== undefined) {
		headers.authorization = authHeader
	}
	return new NextRequest('http://localhost:3000/api/process-emails', {
		method: 'POST',
		headers
	})
}

describe('POST /api/process-emails', () => {
	beforeEach(() => {
		mockProcessEmailsEndpoint.mockResolvedValue({
			processed: 3,
			errors: 0,
			message: 'Processed 3 emails, 0 errors'
		})
		testEnv.CRON_SECRET = VALID_CRON_SECRET
	})

	it('returns 401 when no authorization header is provided', async () => {
		const response = await POST(makeRequest())
		const data = await response.json()

		expect(response.status).toBe(401)
		expect(data.error).toBe('Unauthorized')
	})

	it('returns 401 when an incorrect Bearer token is provided', async () => {
		const response = await POST(makeRequest('Bearer wrong-secret'))
		const data = await response.json()

		expect(response.status).toBe(401)
		expect(data.error).toBe('Unauthorized')
	})

	it('returns 401 when the authorization scheme is not Bearer', async () => {
		const response = await POST(makeRequest(`Basic ${VALID_CRON_SECRET}`))
		const data = await response.json()

		expect(response.status).toBe(401)
		expect(data.error).toBe('Unauthorized')
	})

	it('returns 503 when CRON_SECRET is not configured', async () => {
		testEnv.CRON_SECRET = undefined

		const response = await POST(makeRequest(`Bearer ${VALID_CRON_SECRET}`))
		const data = await response.json()

		expect(response.status).toBe(503)
		expect(data.error).toBe('Cron authentication not configured')
	})

	it('calls processEmailsEndpoint and returns its result on a valid request', async () => {
		const response = await POST(makeRequest(`Bearer ${VALID_CRON_SECRET}`))
		const data = await response.json()

		expect(response.status).toBe(200)
		expect(mockProcessEmailsEndpoint).toHaveBeenCalledTimes(1)
		expect(data.processed).toBe(3)
		expect(data.errors).toBe(0)
	})

	it('returns 500 when processEmailsEndpoint throws', async () => {
		mockProcessEmailsEndpoint.mockRejectedValue(new Error('queue failure'))

		const response = await POST(makeRequest(`Bearer ${VALID_CRON_SECRET}`))
		const data = await response.json()

		expect(response.status).toBe(500)
		expect(data.error).toBe('Processing failed')
	})
})
