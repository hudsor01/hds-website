/**
 * Newsletter Unsubscribe API Route Unit Tests
 *
 * Token-gated unsubscribe: route requires both `email` and a valid HMAC
 * `token` issued at email-send time. Uses the REAL unsubscribe-token
 * module (valid + invalid tokens computed at test setup) so the route's
 * verification runs end to end.
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/newsletter/unsubscribe/route'
import { generateUnsubscribeToken } from '@/lib/unsubscribe-token'

const { mockDbUpdate } = vi.hoisted(() => ({ mockDbUpdate: vi.fn() }))

// Bypass mutation guards (origin + CSRF + rate limit) in unit tests.
vi.mock('@/lib/api/guards', () => ({
	withMutationGuards: (handler: (req: NextRequest) => Promise<Response>) =>
		handler
}))

vi.mock('@/lib/db', () => ({ db: { update: mockDbUpdate } }))

vi.mock('@/lib/schemas/emails', () => ({
	newsletterSubscribers: { email: 'email' }
}))

const TEST_EMAIL = 'user@example.com'

function makeRequest(body: unknown): NextRequest {
	return new NextRequest('http://localhost:3000/api/newsletter/unsubscribe', {
		method: 'POST',
		body: JSON.stringify(body),
		headers: { 'Content-Type': 'application/json' }
	})
}

function updateChain(where: ReturnType<typeof vi.fn>) {
	return { set: vi.fn().mockReturnValue({ where }) }
}

describe('POST /api/newsletter/unsubscribe', () => {
	let validToken: string

	beforeEach(async () => {
		mockDbUpdate.mockReturnValue(updateChain(vi.fn().mockResolvedValue([])))

		// emailSchema lowercases the request email before the route runs, so
		// the token must be computed over the lowercased value too.
		validToken = await generateUnsubscribeToken(TEST_EMAIL)
	})

	it('returns 200 with success:true when email + valid token are provided', async () => {
		const response = await POST(
			makeRequest({ email: TEST_EMAIL, token: validToken })
		)
		const data = await response.json()

		expect(response.status).toBe(200)
		expect(data.success).toBe(true)
	})

	it('calls db.update when token verifies', async () => {
		await POST(makeRequest({ email: TEST_EMAIL, token: validToken }))

		expect(mockDbUpdate).toHaveBeenCalledTimes(1)
	})

	it('returns 400 for a non-email string', async () => {
		const response = await POST(
			makeRequest({ email: 'not-an-email', token: validToken })
		)
		expect(response.status).toBe(400)
	})

	it('returns 400 when the email field is missing', async () => {
		const response = await POST(makeRequest({ token: validToken }))
		expect(response.status).toBe(400)
	})

	it('returns 400 when the token field is missing', async () => {
		const response = await POST(makeRequest({ email: TEST_EMAIL }))
		expect(response.status).toBe(400)
	})

	it('returns 403 when token does not verify', async () => {
		const response = await POST(
			makeRequest({ email: TEST_EMAIL, token: 'definitely-not-the-real-hmac' })
		)

		expect(response.status).toBe(403)
		expect(mockDbUpdate).not.toHaveBeenCalled()
	})

	it('returns 500 when the database update throws', async () => {
		mockDbUpdate.mockReturnValue(
			updateChain(vi.fn().mockRejectedValue(new Error('db connection lost')))
		)

		const response = await POST(
			makeRequest({ email: TEST_EMAIL, token: validToken })
		)
		const data = await response.json()

		expect(response.status).toBe(500)
		expect(data.error).toBe('Unsubscribe failed')
	})
})
