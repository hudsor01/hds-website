/**
 * POST /api/blog/submit, the intake for posts the homelab model writes.
 *
 * @/lib/generated-posts is mocked so no test touches the database.
 * Authorization uses the real validateBlogSubmitAuth with a valid Bearer
 * token, the same way testimonials-route.test.ts does.
 */
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/blog/submit/route'
import { generatedPostFixture } from '../fixtures/generated-post'

const { latestMock, topicsMock, storeMock, deployMock } = vi.hoisted(() => ({
	latestMock: vi.fn(),
	topicsMock: vi.fn(),
	storeMock: vi.fn(),
	deployMock: vi.fn()
}))

vi.mock('@/lib/generated-posts', () => ({
	latestGeneratedDay: latestMock,
	generatedTopics: topicsMock,
	storeGeneratedPost: storeMock,
	triggerDeploy: deployMock
}))

vi.mock('@/lib/rate-limiter', async () =>
	(await import('../test-utils')).mockRateLimiterModule()
)

const testEnv = (
	globalThis as unknown as { __TEST_ENV: Record<string, unknown> }
).__TEST_ENV
const VALID_BLOG_SECRET = 'test-blog-submit-secret-32-chars-ok!!'

function draft(overrides: Record<string, unknown> = {}) {
	const { publishedAt: _p, updatedAt: _u, ...post } = generatedPostFixture()
	return { ...post, model: 'qwen-test', ...overrides }
}

function makeRequest(body: unknown, auth = true): NextRequest {
	return new NextRequest('http://localhost/api/blog/submit', {
		method: 'POST',
		body: typeof body === 'string' ? body : JSON.stringify(body),
		headers: {
			'Content-Type': 'application/json',
			...(auth ? { authorization: `Bearer ${VALID_BLOG_SECRET}` } : {})
		}
	})
}

const DAY_MS = 24 * 60 * 60 * 1000
function daysAgo(n: number): string {
	return new Date(Date.now() - n * DAY_MS).toISOString().slice(0, 10)
}

describe('POST /api/blog/submit', () => {
	beforeEach(() => {
		testEnv.BLOG_SUBMIT_SECRET = VALID_BLOG_SECRET
		latestMock.mockResolvedValue(null)
		topicsMock.mockResolvedValue([])
		storeMock.mockResolvedValue(undefined)
		deployMock.mockResolvedValue('triggered')
	})

	afterEach(() => {
		delete testEnv.BLOG_SUBMIT_SECRET
	})

	it('rejects a request without the blog submit token', async () => {
		const res = await POST(makeRequest(draft(), false))
		expect(res.status).toBe(401)
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('rejects the admin secret, which this route does not accept', async () => {
		const req = new NextRequest('http://localhost/api/blog/submit', {
			method: 'POST',
			body: JSON.stringify(draft()),
			headers: {
				'Content-Type': 'application/json',
				authorization: `Bearer ${String(testEnv.ADMIN_SECRET)}`
			}
		})
		expect((await POST(req)).status).toBe(401)
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('answers 503 until BLOG_SUBMIT_SECRET is set', async () => {
		delete testEnv.BLOG_SUBMIT_SECRET
		expect((await POST(makeRequest(draft()))).status).toBe(503)
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('rejects a body that is not JSON or misses fields', async () => {
		expect((await POST(makeRequest('not json'))).status).toBe(400)
		expect((await POST(makeRequest(draft({ slug: 'Bad Slug' })))).status).toBe(
			400
		)
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('holds to one post a week', async () => {
		latestMock.mockResolvedValue(daysAgo(3))
		const res = await POST(makeRequest(draft()))
		expect(res.status).toBe(409)
		const json = (await res.json()) as { details: { nextAllowed: string } }
		expect(json.details.nextAllowed).toBe(daysAgo(-4))
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('returns every violation for a draft that breaks the rules', async () => {
		const base = draft()
		const res = await POST(
			makeRequest({
				...base,
				body: `${base.body}\n\nOne of my clients saw a 40% jump, and it cost $5,000.`
			})
		)
		expect(res.status).toBe(422)
		const json = (await res.json()) as {
			details: { violations: { rule: string }[] }
		}
		const rules = json.details.violations.map(v => v.rule)
		expect(rules).toContain('GEN-fabrication')
		expect(rules).toContain('GEN-voice')
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('rejects a topic a stored generated post already covers', async () => {
		topicsMock.mockResolvedValue([
			{
				slug: 'older-generated',
				title: 'Something Else',
				targetKeyword: 'gutter cleaning booking page'
			}
		])
		const res = await POST(makeRequest(draft()))
		expect(res.status).toBe(422)
		expect(storeMock).not.toHaveBeenCalled()
	})

	it('stores an accepted draft dated today and triggers a deploy', async () => {
		latestMock.mockResolvedValue(daysAgo(7))
		const res = await POST(makeRequest(draft()))
		expect(res.status).toBe(201)
		const today = new Date().toISOString().slice(0, 10)
		const json = (await res.json()) as {
			data: { slug: string; url: string; publishedAt: string; deploy: string }
		}
		expect(json.data).toEqual({
			slug: 'gutter-cleaning-booking-page',
			url: '/blog/gutter-cleaning-booking-page',
			publishedAt: today,
			deploy: 'triggered'
		})
		expect(storeMock).toHaveBeenCalledTimes(1)
		const [stored, model] = storeMock.mock.calls[0] as [
			{ publishedAt: string; updatedAt: string },
			string
		]
		expect(stored.publishedAt).toBe(today)
		expect(stored.updatedAt).toBe(today)
		expect(model).toBe('qwen-test')
		expect(deployMock).toHaveBeenCalledTimes(1)
	})
})
