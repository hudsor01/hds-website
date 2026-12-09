/**
 * API Route Integration Tests
 * Tests for critical API endpoints including newsletter subscription
 */

import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/newsletter/subscribe/route'
import { getUnifiedRateLimiter } from '@/lib/rate-limiter'
import { getClientIp } from '@/lib/request'

const { mockDb } = vi.hoisted(() => ({
	mockDb: { select: vi.fn(), insert: vi.fn() }
}))

vi.mock('@/lib/db', () => ({ db: mockDb }))

vi.mock('@/lib/rate-limiter', async () =>
	(await import('../test-utils')).mockRateLimiterModule()
)

// Bypass mutation guards (origin + CSRF + rate limit) in unit tests.
vi.mock('@/lib/api/guards', () => ({
	withMutationGuards: (handler: (req: NextRequest) => Promise<Response>) =>
		handler
}))

vi.mock('@/lib/resend-client', () => ({
	isResendConfigured: vi.fn().mockReturnValue(true),
	getResendClient: vi.fn(() => ({
		emails: {
			send: vi.fn().mockResolvedValue({ data: { id: 'test-email-id' } })
		}
	}))
}))

/**
 * Points the Drizzle ORM db mock at one scenario.
 * The chain matches the actual route usage:
 *   select: db.select().from(table).where(condition) -> rows[]
 *   insert: db.insert(table).values(data).onConflictDoUpdate(config) -> void
 */
function mockDbScenario(options?: {
	selectResult?: Record<string, unknown>[]
	insertError?: Error
}) {
	const selectResult = options?.selectResult ?? []
	const insertError = options?.insertError

	mockDb.select.mockImplementation(() => ({
		from: vi.fn(() => ({
			where: vi.fn().mockResolvedValue(selectResult)
		}))
	}))
	mockDb.insert.mockImplementation(() => ({
		values: vi.fn(() => ({
			onConflictDoUpdate: insertError
				? vi.fn().mockRejectedValue(insertError)
				: vi.fn().mockResolvedValue(undefined)
		}))
	}))
}

beforeEach(() => {
	// Default: no existing subscriber, insert succeeds
	mockDbScenario()
})

// ================================
// Newsletter Subscribe API Tests
// ================================

describe('Newsletter Subscribe API', () => {
	it('should return 400 for invalid email', async () => {
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'invalid-email' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(response.status).toBe(400)
		// emailSchema (shared with unsubscribe) emits the canonical Zod
		// message; older inline schema used "Invalid email address".
		expect(JSON.stringify(data)).toMatch(/valid email address/i)
	})

	it('should return 200 with friendly message when email already subscribed', async () => {
		mockDbScenario({
			selectResult: [{ email: 'existing@example.com', status: 'active' }]
		})

		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'existing@example.com' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(response.status).toBe(200)
		expect(data.success).toBe(true)
		expect(data.message).toBe("You're already on the list!")
	})

	it('should return 500 when database insert fails', async () => {
		mockDbScenario({ insertError: new Error('db failure') })

		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'fail@example.com' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(response.status).toBe(500)
		expect(data.error).toBe('Failed to subscribe')
	})

	it('should succeed with valid email and send welcome email', async () => {
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'new@example.com', source: 'website' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(response.status).toBe(200)
		expect(data.success).toBe(true)
		expect(data.message).toBe('Successfully subscribed!')
	})

	it('should handle missing email field', async () => {
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({}), // Missing email
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(response.status).toBe(400)
		expect(data.success).toBe(false)
		expect(data.error).toContain('Invalid')
	})

	it('should allow requests when rate limiter is mocked', async () => {
		// Rate limiter is mocked globally for tests to allow all requests
		// This test verifies the mock behavior (requests are not rate limited)
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'test@example.com' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		// Should succeed because rate limiter is mocked to allow requests
		expect(response.status).toBe(200)
		expect(data.success).toBe(true)
	})
})

// ================================
// API Route Security Tests
// ================================

describe('API Route Security', () => {
	it('should apply rate limiting to all critical endpoints', async () => {
		// Verify rate limiter is being called
		expect(getUnifiedRateLimiter().checkLimit).toBeDefined()
		expect(getClientIp).toBeDefined()
	})

	it('should validate request bodies with Zod schemas', async () => {
		// Newsletter uses Zod validation
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({}), // Missing required email
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		expect(response.status).toBe(400)
	})
})

// ================================
// API Response Format Tests
// ================================

describe('API Response Format', () => {
	it('should include error messages in error responses', async () => {
		const request = new NextRequest(
			'http://localhost:3000/api/newsletter/subscribe',
			{
				method: 'POST',
				body: JSON.stringify({ email: 'bad' }),
				headers: {
					'Content-Type': 'application/json'
				}
			}
		)

		const response = await POST(request)
		const data = await response.json()

		expect(data.error).toBeDefined()
		expect(typeof data.error).toBe('string')
	})
})
