/**
 * Resend resolves with `{ error }` when it refuses a send. Every sender must
 * treat that as a failure: log it, never log success, and keep drips retryable.
 */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '@/lib/logger'

const { send, afterTasks, mockDb, updates, claimDuePendingEmails } = vi.hoisted(
	() => ({
		send: vi.fn(),
		afterTasks: [] as Array<() => unknown>,
		mockDb: { select: vi.fn(), insert: vi.fn(), update: vi.fn() },
		updates: [] as Array<Record<string, unknown>>,
		claimDuePendingEmails: vi.fn()
	})
)

vi.mock('next/server', async importOriginal => ({
	...(await importOriginal<typeof import('next/server')>()),
	after: (task: () => unknown) => {
		afterTasks.push(task)
	}
}))
vi.mock('@/lib/resend-client', () => ({
	isResendConfigured: () => true,
	getResendClient: () => ({ emails: { send } })
}))
vi.mock('@/lib/db', () => ({ db: mockDb }))
vi.mock('@/lib/scheduled-emails-claim', () => ({ claimDuePendingEmails }))
vi.mock('@/lib/notifications', () => ({ notifyHighValueLead: vi.fn() }))
vi.mock('@/lib/unsubscribe-token', () => ({
	buildUnsubscribeUrl: () => Promise.resolve('https://example.com/u')
}))
vi.mock('@/lib/api/guards', () => ({
	withMutationGuards: (handler: unknown) => handler
}))
vi.mock('@/lib/testimonials', () => ({
	purgeTestimonialCaches: () => {},
	claimTokenAndSubmitTestimonial: () =>
		Promise.resolve({ ok: true, testimonialId: 't1' })
}))

import { POST as calculatorSubmit } from '@/app/api/calculators/submit/route'
import { POST as newsletterSubscribe } from '@/app/api/newsletter/subscribe/route'
import { POST as testimonialSubmit } from '@/app/api/testimonials/submit/route'
import { sendAdminNotification, sendWelcomeEmail } from '@/lib/contact-service'
import { getEmailSequences } from '@/lib/email-utils'
import { processEmailsEndpoint } from '@/lib/scheduled-emails'
import { sendEmail } from '@/lib/send-email'

const REFUSED = {
	data: null,
	error: { name: 'daily_quota_exceeded', message: 'Quota hit', statusCode: 429 }
}
const ACCEPTED = { data: { id: 'email-1' }, error: null }
const QUOTA_ERROR = 'Resend daily_quota_exceeded: Quota hit'

function post(path: string, body: unknown): NextRequest {
	return new NextRequest(`http://localhost${path}`, {
		method: 'POST',
		body: JSON.stringify(body),
		headers: { 'Content-Type': 'application/json' }
	})
}

async function runAfterTasks() {
	for (const task of afterTasks) {
		await task()
	}
}

function loggedErrors() {
	return vi
		.mocked(logger.error)
		.mock.calls.map(([message, error]) => [
			message,
			error instanceof Error ? error.message : error
		])
}

beforeEach(() => {
	vi.clearAllMocks()
	afterTasks.length = 0
	updates.length = 0
	send.mockResolvedValue(REFUSED)
	const rows = Object.assign(Promise.resolve([]), {
		limit: () => Promise.resolve([])
	})
	mockDb.select.mockReturnValue({
		from: () => Object.assign(Promise.resolve([]), { where: () => rows })
	})
	const inserted = Object.assign(Promise.resolve([{ id: 'lead-1' }]), {
		returning: () => Promise.resolve([{ id: 'lead-1' }]),
		onConflictDoUpdate: () => Promise.resolve([{ id: 'lead-1' }]),
		onConflictDoNothing: () => Promise.resolve([{ id: 'lead-1' }])
	})
	mockDb.insert.mockReturnValue({ values: () => inserted })
	mockDb.update.mockReturnValue({
		set: (values: Record<string, unknown>) => {
			updates.push(values)
			return { where: () => Promise.resolve() }
		}
	})
})

describe('sendEmail', () => {
	const payload = { from: 'a@b.co', to: 'c@d.co', subject: 's', text: 't' }

	it('throws with the Resend error name and message', async () => {
		await expect(sendEmail(payload)).rejects.toThrow(QUOTA_ERROR)
	})

	it('resolves when Resend accepts the email', async () => {
		send.mockResolvedValue(ACCEPTED)
		await expect(sendEmail(payload)).resolves.toBeUndefined()
	})
})

describe('a send Resend refuses', () => {
	it('is logged by the calculator route, which claims no success', async () => {
		const res = await calculatorSubmit(
			post('/api/calculators/submit', {
				calculator_type: 'roi-calculator',
				email: 'lead@example.com',
				inputs: { monthlyTraffic: 100 },
				results: { total: 1 }
			})
		)
		expect(res.status).toBe(200)
		await runAfterTasks()

		expect(send).toHaveBeenCalledTimes(2)
		expect(loggedErrors()).toEqual(
			expect.arrayContaining([
				['Failed to send results email', QUOTA_ERROR],
				['Failed to send admin notification', QUOTA_ERROR]
			])
		)
		const infos = vi.mocked(logger.info).mock.calls.map(([m]) => m)
		expect(infos).not.toContain('Results email sent')
		expect(infos).not.toContain('Admin notification sent')
	})

	it('is logged by the newsletter route', async () => {
		const res = await newsletterSubscribe(
			post('/api/newsletter/subscribe', { email: 'lead@example.com' })
		)
		expect(res.status).toBe(200)
		await runAfterTasks()

		expect(loggedErrors()).toEqual(
			expect.arrayContaining([
				['Failed to send welcome email:', QUOTA_ERROR],
				['Failed to send admin notification:', QUOTA_ERROR]
			])
		)
	})

	it('is logged by the testimonial route', async () => {
		const res = await testimonialSubmit(
			post('/api/testimonials/submit', {
				token: 'tok_123',
				client_name: 'Test Client',
				rating: 4,
				content: 'Clear communication and the site launched when promised.'
			})
		)
		expect(res.status).toBe(200)
		await runAfterTasks()

		expect(loggedErrors()).toEqual([
			['Failed to send admin notification for testimonial', QUOTA_ERROR]
		])
	})
})

describe('contact emails', () => {
	const data = {
		firstName: 'Ann',
		lastName: 'Lee',
		email: 'ann@example.com',
		message: 'Hello'
	} as Parameters<typeof sendAdminNotification>[0]
	const sequenceId = Object.keys(getEmailSequences())[0] as Parameters<
		typeof sendWelcomeEmail
	>[1]
	const variables = {} as Parameters<typeof sendWelcomeEmail>[2]

	it('report failure when Resend refuses', async () => {
		expect(await sendAdminNotification(data, 50, sequenceId, logger)).toBe(
			false
		)
		expect(await sendWelcomeEmail(data, sequenceId, variables, logger)).toBe(
			false
		)
		expect(loggedErrors()).toHaveLength(2)
	})

	it('report success without a warning when Resend accepts', async () => {
		send.mockResolvedValue(ACCEPTED)
		expect(await sendAdminNotification(data, 50, sequenceId, logger)).toBe(true)
		expect(await sendWelcomeEmail(data, sequenceId, variables, logger)).toBe(
			true
		)
		expect(logger.warn).not.toHaveBeenCalled()
	})
})

describe('scheduled drips', () => {
	const drip = (retryCount: number) => ({
		id: 'drip-1',
		recipientEmail: 'ann@example.com',
		recipientName: 'Ann',
		sequenceId: Object.keys(getEmailSequences())[0],
		variables: {},
		retryCount
	})

	it.each([
		[0, 'pending'],
		[2, 'failed']
	])(
		'a refused send after %i retries is stored as %s',
		async (retryCount, status) => {
			claimDuePendingEmails.mockResolvedValue([drip(retryCount)])
			await processEmailsEndpoint()
			expect(updates).toEqual([
				{ status, error: QUOTA_ERROR, retryCount: retryCount + 1 }
			])
		}
	)

	it('an accepted send is stored as sent', async () => {
		send.mockResolvedValue(ACCEPTED)
		claimDuePendingEmails.mockResolvedValue([drip(0)])
		await processEmailsEndpoint()
		expect(updates).toEqual([{ status: 'sent', sentAt: expect.any(Date) }])
	})
})
