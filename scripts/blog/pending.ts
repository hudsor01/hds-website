/**
 * Print the slugs of posts whose date has arrived but that are not on the live
 * site yet, one per line. The publish-scheduled-posts workflow runs this daily
 * and triggers a production rebuild when it prints anything, so a post dated
 * today goes live without a commit.
 *   bun run scripts/blog/pending.ts https://hudsondigitalsolutions.com
 * Only posts dated within the last LOOKBACK_DAYS are checked, which keeps the
 * request count small and still catches a post a missed run left behind.
 */
import { isLive, listPostFiles, parsePost } from './lib'

const LOOKBACK_DAYS = 7
const DAY_MS = 86_400_000

/** Per-request timeout, so a stalled connection cannot hang the job. */
const REQUEST_TIMEOUT_MS = 15_000
/** Total tries per URL. Delays between them: 1s, 2s, 4s. */
export const MAX_ATTEMPTS = 4
const BASE_DELAY_MS = 1_000

export interface OnSiteDeps {
	fetch: (url: string, init: RequestInit) => Promise<Response>
	sleep: (ms: number) => Promise<void>
}

const defaultDeps: OnSiteDeps = {
	fetch: (url, init) => fetch(url, init),
	sleep: ms => Bun.sleep(ms)
}

/**
 * 200 means live, 404 means not live. Anything else is retried: a dropped
 * socket (ECONNRESET), a timeout or a 5xx is what a production deploy swap or
 * an edge blip looks like, and it says nothing about the post. On 2026-12-03 a
 * single ECONNRESET during the confirm loop failed the workflow even though
 * the post went live. Only a status that stays wrong after MAX_ATTEMPTS throws.
 */
export async function isOnSite(
	baseUrl: string,
	slug: string,
	deps: OnSiteDeps = defaultDeps
): Promise<boolean> {
	const url = `${baseUrl}/blog/${slug}`
	let lastError: unknown
	for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
		try {
			const response = await deps.fetch(url, {
				method: 'HEAD',
				redirect: 'manual',
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
			})
			if (response.status === 404) {
				return false
			}
			if (response.ok) {
				return true
			}
			lastError = new Error(
				`${url} returned ${response.status}, expected 200 or 404`
			)
		} catch (error) {
			lastError = error
		}
		if (attempt < MAX_ATTEMPTS) {
			const delay = BASE_DELAY_MS * 2 ** (attempt - 1)
			console.warn(
				`blog:pending - ${url} attempt ${attempt}/${MAX_ATTEMPTS} failed (${errorSummary(lastError)}), retrying in ${delay}ms`
			)
			await deps.sleep(delay)
		}
	}
	throw new Error(
		`${url} failed after ${MAX_ATTEMPTS} attempts: ${errorSummary(lastError)}`,
		{ cause: lastError }
	)
}

function errorSummary(error: unknown): string {
	if (error instanceof Error) {
		const code = (error as { code?: unknown }).code
		return typeof code === 'string'
			? `${code}: ${error.message}`
			: error.message
	}
	return String(error)
}

async function main(): Promise<void> {
	const baseUrl = process.argv[2]?.replace(/\/$/, '')
	if (!baseUrl?.startsWith('https://')) {
		throw new Error('usage: pending.ts <https://site-origin>')
	}

	const now = new Date()
	const since = now.getTime() - LOOKBACK_DAYS * DAY_MS
	const due = listPostFiles()
		.map(file => parsePost(file))
		.filter(p => isLive(p.data, now) && Date.parse(p.data.publishedAt) >= since)

	const pending: string[] = []
	for (const post of due) {
		if (!(await isOnSite(baseUrl, post.slug))) {
			pending.push(post.slug)
		}
	}

	console.warn(
		`blog:pending - ${due.length} post(s) dated in the last ${LOOKBACK_DAYS} days, ${pending.length} not live yet`
	)
	if (pending.length > 0) {
		process.stdout.write(`${pending.join('\n')}\n`)
	}
}

if (import.meta.main) {
	await main()
}
