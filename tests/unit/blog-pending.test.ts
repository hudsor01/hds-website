/**
 * Tests for the live-site check in scripts/blog/pending.ts, which the
 * publish-scheduled-posts workflow polls after a rebuild. fetch and sleep are
 * injected, so no network or global mock is involved.
 */
import { describe, expect, test } from 'bun:test'
import {
	isOnSite,
	MAX_ATTEMPTS,
	type OnSiteDeps
} from '../../scripts/blog/pending'

type Step = number | Error

function deps(steps: Step[]): OnSiteDeps & { calls: number; delays: number[] } {
	const state = {
		calls: 0,
		delays: [] as number[],
		fetch: async () => {
			const step = steps[Math.min(state.calls, steps.length - 1)]
			state.calls++
			if (step instanceof Error) {
				throw step
			}
			return new Response(null, { status: step })
		},
		sleep: async (ms: number) => {
			state.delays.push(ms)
		}
	}
	return state
}

function connReset(): Error {
	return Object.assign(
		new Error('The socket connection was closed unexpectedly'),
		{
			code: 'ECONNRESET'
		}
	)
}

const BASE = 'https://example.com'

describe('isOnSite', () => {
	test('200 is live, with one request', async () => {
		const d = deps([200])
		expect(await isOnSite(BASE, 'post', d)).toBe(true)
		expect(d.calls).toBe(1)
	})

	test('404 is not live, with no retry', async () => {
		const d = deps([404])
		expect(await isOnSite(BASE, 'post', d)).toBe(false)
		expect(d.calls).toBe(1)
	})

	test('retries a dropped socket, then reports the real status', async () => {
		const d = deps([connReset(), 200])
		expect(await isOnSite(BASE, 'post', d)).toBe(true)
		expect(d.calls).toBe(2)
		expect(d.delays).toEqual([1_000])
	})

	test('retries a 5xx during a deploy swap', async () => {
		const d = deps([503, 502, 404])
		expect(await isOnSite(BASE, 'post', d)).toBe(false)
		expect(d.delays).toEqual([1_000, 2_000])
	})

	test('throws once every attempt fails, naming the cause', async () => {
		const d = deps([connReset()])
		await expect(isOnSite(BASE, 'post', d)).rejects.toThrow(
			`${BASE}/blog/post failed after ${MAX_ATTEMPTS} attempts: ECONNRESET`
		)
		expect(d.calls).toBe(MAX_ATTEMPTS)
		expect(d.delays).toEqual([1_000, 2_000, 4_000])
	})

	test('a persistent unexpected status still fails', async () => {
		const d = deps([301])
		await expect(isOnSite(BASE, 'post', d)).rejects.toThrow('returned 301')
		expect(d.calls).toBe(MAX_ATTEMPTS)
	})
})
