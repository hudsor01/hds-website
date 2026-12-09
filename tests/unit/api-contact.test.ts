/**
 * /api/contact POST handler smoke tests.
 *
 * Validates the boundary: Zod gate via contactFormSchema, lead row insert,
 * email-send branch toggle on isResendConfigured(), and the response
 * envelope. The fire-and-forget side-effects scheduled via next/server
 * `after()` are stubbed in tests/setup.ts.
 */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/contact/route'

const { mockDb, mockIsResendConfigured } = vi.hoisted(() => ({
	mockDb: { insert: vi.fn(), select: vi.fn() },
	mockIsResendConfigured: vi.fn()
}))

vi.mock('@/lib/db', () => ({ db: mockDb }))

vi.mock('@/lib/contact-service', () => ({
	checkForSecurityThreats: vi.fn(),
	prepareEmailVariables: vi.fn().mockReturnValue({
		firstName: 'Riley',
		lastName: 'Sanders'
	}),
	sendAdminNotification: vi.fn().mockResolvedValue(undefined),
	sendWelcomeEmail: vi.fn().mockResolvedValue(undefined),
	sendLeadNotifications: vi.fn().mockResolvedValue(undefined),
	scheduleFollowUpEmails: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@/lib/resend-client', () => ({
	isResendConfigured: mockIsResendConfigured,
	getResendClient: vi.fn(() => ({
		emails: {
			send: vi.fn().mockResolvedValue({ data: { id: 'test-id' } })
		}
	}))
}))

// Bypass mutation guards (origin + CSRF + rate limit) in unit tests.
vi.mock('@/lib/api/guards', () => ({
	withMutationGuards: (handler: (req: NextRequest) => Promise<Response>) =>
		handler
}))

const VALID_BODY = {
	firstName: 'Riley',
	lastName: 'Sanders',
	email: 'riley@example.com',
	phone: '555-123-4567',
	company: 'Riley Co',
	service: 'website-design',
	budget: '15k-50k',
	timeline: '1-month',
	message: 'Looking to refresh the marketing site.'
}

function makeRequest(body: unknown): NextRequest {
	return new NextRequest('http://localhost/api/contact', {
		method: 'POST',
		body: JSON.stringify(body),
		headers: { 'Content-Type': 'application/json' }
	})
}

interface MockOpts {
	resendConfigured: boolean
	dbInsertThrows?: boolean
}

function mockContactService(opts: MockOpts) {
	mockIsResendConfigured.mockReturnValue(opts.resendConfigured)
	if (opts.dbInsertThrows) {
		mockDb.insert.mockReturnValue({
			values: vi.fn().mockReturnValue({
				returning: vi.fn().mockRejectedValue(new Error('pg connection lost'))
			})
		})
	}
}

describe('POST /api/contact', () => {
	beforeEach(() => {
		// Default: the insert succeeds without returning a lead id
		mockDb.insert.mockReturnValue({
			values: vi.fn().mockReturnValue({
				returning: vi.fn().mockResolvedValue([])
			})
		})
		mockDb.select.mockReturnValue({
			from: vi.fn().mockReturnValue({
				where: vi.fn().mockReturnValue({
					limit: vi.fn().mockResolvedValue([])
				})
			})
		})
	})

	it('returns 200 with success envelope for a well-formed submission (Resend configured)', async () => {
		mockContactService({ resendConfigured: true })
		const res = await POST(makeRequest(VALID_BODY))
		const json = (await res.json()) as {
			success: boolean
			message?: string
		}
		expect(res.status).toBe(200)
		expect(json.success).toBe(true)
		expect(json.message).toContain('successfully')
	})

	it('returns 200 in test mode when Resend is unconfigured', async () => {
		mockContactService({ resendConfigured: false })
		const res = await POST(makeRequest(VALID_BODY))
		const json = (await res.json()) as {
			success: boolean
			message?: string
		}
		expect(res.status).toBe(200)
		expect(json.success).toBe(true)
		expect(json.message).toContain('test mode')
	})

	it('returns 400 when required fields are missing', async () => {
		mockContactService({ resendConfigured: true })
		const res = await POST(
			makeRequest({
				firstName: 'Riley',
				email: 'riley@example.com',
				message: 'hi'
			})
		)
		expect(res.status).toBe(400)
	})

	it('returns 400 when honeypot is non-empty (spam)', async () => {
		mockContactService({ resendConfigured: true })
		const res = await POST(
			makeRequest({ ...VALID_BODY, honeypot: 'i-am-a-bot' })
		)
		expect(res.status).toBe(400)
	})

	it('returns 400 when email is malformed', async () => {
		mockContactService({ resendConfigured: true })
		const res = await POST(
			makeRequest({ ...VALID_BODY, email: 'not-an-email' })
		)
		expect(res.status).toBe(400)
	})

	it('still returns 200 when the leads DB insert throws (logged, not surfaced)', async () => {
		mockContactService({ resendConfigured: true, dbInsertThrows: true })
		const res = await POST(makeRequest(VALID_BODY))
		expect(res.status).toBe(200)
	})

	const ATTRIBUTION = {
		utmSource: 'google',
		utmMedium: 'cpc',
		utmCampaign: 'dfw-web-design',
		gclid: 'GCLID123',
		landingPage: '/services',
		firstTouchAt: '2026-01-01T00:00:00.000Z',
		lastTouchAt: '2026-01-01T00:00:00.000Z'
	}

	it('persists attribution to leads.metadata and writes a lead_attribution row', async () => {
		mockContactService({ resendConfigured: true })
		const valuesCalls: Record<string, unknown>[] = []
		mockDb.insert.mockImplementation(() => ({
			values: vi.fn((v: Record<string, unknown>) => {
				valuesCalls.push(v)
				return {
					returning: vi.fn().mockResolvedValue([{ id: 'lead-uuid' }])
				}
			})
		}))

		const res = await POST(
			makeRequest({ ...VALID_BODY, attribution: ATTRIBUTION })
		)

		expect(res.status).toBe(200)
		expect(valuesCalls).toHaveLength(2)

		const leadsValues = valuesCalls[0] as Record<string, unknown>
		const touch = valuesCalls[1] as Record<string, unknown>
		const meta = leadsValues.metadata as {
			attribution: { gclid: string; utmSource: string }
		}
		expect(meta.attribution.gclid).toBe('GCLID123')
		expect(meta.attribution.utmSource).toBe('google')

		// Lead fields that were previously dropped are now persisted.
		expect(leadsValues.phone).toBe('555-123-4567')
		expect(leadsValues.company).toBe('Riley Co')
		expect(typeof leadsValues.score).toBe('number')

		expect(touch.leadId).toBe('lead-uuid')
		expect(touch.touchpoint).toBe('conversion')
		expect(touch.channel).toBe('paid_search')
		expect(touch.source).toBe('google')
		expect(touch.campaign).toBe('dfw-web-design')
	})

	it('skips the lead_attribution insert when no lead id is returned', async () => {
		mockContactService({ resendConfigured: true })
		const valuesCalls: unknown[] = []
		mockDb.insert.mockImplementation(() => ({
			values: vi.fn((v: unknown) => {
				valuesCalls.push(v)
				return { returning: vi.fn().mockResolvedValue([]) }
			})
		}))

		const res = await POST(
			makeRequest({ ...VALID_BODY, attribution: ATTRIBUTION })
		)

		expect(res.status).toBe(200)
		// Only the leads insert ran; no touchpoint row without a lead id.
		expect(valuesCalls).toHaveLength(1)
	})

	it('still returns 200 when the lead_attribution insert throws (lead already saved)', async () => {
		mockContactService({ resendConfigured: true })
		let insertCall = 0
		mockDb.insert.mockImplementation(() => {
			insertCall++
			if (insertCall === 1) {
				return {
					values: vi.fn().mockReturnValue({
						returning: vi.fn().mockResolvedValue([{ id: 'lead-uuid' }])
					})
				}
			}
			return {
				values: vi.fn().mockRejectedValue(new Error('touchpoint write failed'))
			}
		})

		const res = await POST(
			makeRequest({ ...VALID_BODY, attribution: ATTRIBUTION })
		)

		expect(res.status).toBe(200)
	})
})
