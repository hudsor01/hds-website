/**
 * The gate a homelab-model post must pass before /api/blog/submit stores it
 * (scripts/blog/generated.ts), and how a stored row joins the build.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runBuild } from '../../scripts/blog/build'
import { rowToPost, shouldLoadDatabasePosts } from '../../scripts/blog/db-posts'
import {
	type ExistingPost,
	type GeneratedPost,
	generatedToParsed,
	siteLinkTargets,
	validateGenerated
} from '../../scripts/blog/generated'
import { generatedPostFixture } from '../fixtures/generated-post'

const LINKS = siteLinkTargets(['real-post'])
const NONE: ExistingPost[] = []

function rules(post: GeneratedPost, existing: ExistingPost[] = NONE): string[] {
	return validateGenerated(post, existing, LINKS).map(v => v.rule)
}

function withBody(extra: string): GeneratedPost {
	const base = generatedPostFixture()
	return { ...base, body: `${base.body}\n\n${extra}` }
}

describe('validateGenerated', () => {
	test('the fixture passes every rule', () => {
		expect(validateGenerated(generatedPostFixture(), NONE, LINKS)).toEqual([])
	})

	test('thin content fails the shared word floor', () => {
		expect(
			rules(generatedPostFixture({ body: '## Short\n\nToo short.' }))
		).toContain('R8')
	})

	test('title, excerpt and structure limits are errors', () => {
		expect(rules(generatedPostFixture({ title: 'x'.repeat(61) }))).toContain(
			'GEN-title'
		)
		expect(rules(generatedPostFixture({ excerpt: 'Too short.' }))).toContain(
			'GEN-excerpt'
		)
		const flat = generatedPostFixture()
		expect(rules({ ...flat, body: flat.body.replaceAll('## ', '') })).toContain(
			'GEN-structure'
		)
	})

	test('a fabrication error quotes the phrase so the model can fix it', () => {
		const messages = validateGenerated(
			withBody('Shops that answer fast close 30% more of their quotes.'),
			NONE,
			LINKS
		).map(v => v.message)
		expect(
			messages.some(m => m.includes('close 30% more of their quotes'))
		).toBe(true)
	})

	test('a sentence used twice is filler', () => {
		expect(
			rules(
				withBody(
					'This takes minutes to set up today. It is simple.\n\nAnother step. This takes minutes to set up today.'
				)
			)
		).toContain('GEN-repetition')
	})

	test('AI tells and a comma before "and" are errors', () => {
		expect(rules(withBody('We leverage the right tools.'))).toContain(
			'GEN-voice'
		)
		expect(rules(withBody('Fast, simple, and clear.'))).toContain('GEN-voice')
	})

	test('prices, statistics and client stories are fabrication', () => {
		expect(rules(withBody('A site like this runs $4,000.'))).toContain(
			'GEN-fabrication'
		)
		expect(rules(withBody('Bookings rose 40% in a month.'))).toContain(
			'GEN-fabrication'
		)
		expect(rules(withBody('One of my clients doubled her calls.'))).toContain(
			'GEN-fabrication'
		)
		expect(rules(withBody('I watched an owner lose the job.'))).toContain(
			'GEN-fabrication'
		)
		for (const story of [
			'I see this in Dallas and Fort Worth every week.',
			'The owner tells me the website looks professional.',
			'Clients always ask me about speed.',
			'I have seen this pattern in Dallas and Fort Worth enough times to know.',
			"I've watched owners lose bookings to slow pages.",
			'I have seen this work for local businesses across Dallas-Fort Worth.',
			'The results are consistent.',
			'I have done this for years.',
			'I have the data to prove it.',
			'I have the results to back it up.',
			'In my experience, short forms win.',
			'Time and again, the fix is the form.',
			'Most owners I talk to skip this step.'
		]) {
			expect(rules(withBody(story))).toContain('GEN-fabrication')
		}
		for (const claim of [
			'Owners spend 20 hours a week on admin.',
			'That is 800 hours a year.',
			'You will get 40 leads.',
			'Reply within 5 minutes.',
			'It takes 2 to 3 weeks.',
			'Revenue rose twenty percent.',
			'A roofer gets fifty leads a month.',
			'That is four hours lost every week.',
			'Reply within five minutes.',
			'It adds twenty-five new customers.'
		]) {
			expect(rules(withBody(claim))).toContain('GEN-fabrication')
		}
	})

	test("Richard's own published figures are allowed", () => {
		expect(
			rules(
				withBody(
					'I scaled a partner network 2,200%, hit 95% forecast accuracy and drove $3.7M.'
				)
			)
		).toEqual([])
		expect(
			rules(
				withBody(
					'I hit ninety-five percent forecast accuracy in revenue operations.'
				)
			)
		).toEqual([])
		expect(
			rules(
				withBody(
					'I grew a partner network by 2,200 percent and hit 95 percent accuracy.'
				)
			)
		).toEqual([])
		expect(rules(withBody('Calls rose 40 percent.'))).toContain(
			'GEN-fabrication'
		)
		expect(
			rules(withBody('One call is all it takes. Two choices remain.'))
		).toEqual([])
		expect(
			rules(
				withBody(
					'What I learned in revenue operations is that accuracy comes from removing guesswork.'
				)
			)
		).toEqual([])
		expect(rules(withBody('Forecasts hit 195% of plan.'))).toContain(
			'GEN-fabrication'
		)
	})

	test('every link form the renderer accepts goes through the allowlist', () => {
		for (const link of [
			'[Run](javascript:alert(1))',
			'[Mail](mailto:someone@example.com)',
			'<https://example.com>',
			'Visit https://example.com today.',
			'[Ref][ext]\n\n[ext]: https://example.com',
			'[Proto](//example.com/x)',
			'[Query](/tools/cost-estimator?ref=x)'
		]) {
			expect(rules(withBody(link))).toContain('GEN-links')
		}
	})

	test('raw HTML is rejected, quoted or not', () => {
		expect(rules(withBody('<a href=https://example.com>x</a>'))).toContain(
			'GEN-html'
		)
		expect(rules(withBody('<a href="/contact">x</a>'))).toContain('GEN-html')
		expect(rules(withBody('<script>alert(1)</script>'))).toContain('GEN-html')
		expect(rules(withBody('![x](https://example.com/p.gif)'))).toContain(
			'GEN-html'
		)
		expect(rules(withBody('![x](/logo.png)'))).toContain('GEN-html')
	})

	test('links must be internal, real and include a call to action', () => {
		expect(rules(withBody('[Docs](https://example.com/guide)'))).toContain(
			'GEN-links'
		)
		expect(rules(withBody('[Old](/blog/not-a-post)'))).toContain('GEN-links')
		expect(rules(withBody('[Tool](/tools/not-a-tool)'))).toContain('GEN-links')
		expect(
			rules(withBody('[Post](/blog/real-post) [Tag](/blog/tag/seo)'))
		).toEqual([])
		const base = generatedPostFixture()
		const noCta = base.body
			.replace('(/tools/cost-estimator)', '(/services/web-design)')
			.replace('(/contact)', '(/blog/real-post)')
		expect(rules({ ...base, body: noCta })).toContain('GEN-links')
	})

	test('a repeated slug, keyword or near-identical title is a duplicate', () => {
		const post = generatedPostFixture()
		expect(rules(post, [{ slug: post.slug, title: 'Unrelated' }])).toContain(
			'GEN-duplicate'
		)
		expect(
			rules(post, [
				{ slug: 'other', title: 'Unrelated', targetKeyword: post.targetKeyword }
			])
		).toContain('GEN-duplicate')
		expect(
			rules(post, [
				{ slug: 'other', title: 'Planning Your Gutter Cleaning Booking Page' }
			])
		).toContain('GEN-duplicate')
		expect(
			rules(generatedPostFixture({ targetKeyword: 'call to action' }), [
				{
					slug: 'cta',
					title: 'Something Else Entirely',
					targetKeyword: 'call to action best practices'
				}
			])
		).toContain('GEN-duplicate')
		expect(
			rules(generatedPostFixture({ targetKeyword: 'booking page' }), [
				{ slug: 'other', title: 'Unrelated', targetKeyword: 'facebook page' }
			])
		).not.toContain('GEN-duplicate')
		expect(
			rules(post, [{ slug: 'other', title: 'Choosing a Roofing Contractor' }])
		).toEqual([])
	})
})

describe('generated posts in the build', () => {
	let dir: string
	const out = (): string => join(dir, 'out.ts')

	beforeEach(() => {
		dir = mkdtempSync(join(tmpdir(), 'blog-generated-'))
	})

	afterEach(() => {
		rmSync(dir, { recursive: true, force: true })
	})

	test('a stored post compiles, lists in the index and only warns as an orphan', () => {
		const post = generatedToParsed(
			generatedPostFixture({
				publishedAt: '2026-03-01',
				updatedAt: '2026-03-01'
			})
		)
		const result = runBuild(dir, new Date('2026-03-02T12:00:00Z'), out(), [
			post
		])
		expect(result.posts.map(p => p.slug)).toEqual([post.slug])
		expect(result.posts[0]?.authorSlug).toBe('richard-hudson')
		expect(result.index).toEqual([
			{
				slug: post.slug,
				title: post.data.title,
				targetKeyword: post.data.targetKeyword ?? null,
				publishedAt: '2026-03-01'
			}
		])
		expect(result.warnings.map(w => w.rule)).toEqual(['LINK-orphan'])
	})

	test('database rows map onto the post shape', () => {
		expect(
			rowToPost({
				slug: 's',
				title: 't',
				excerpt: 'e',
				body: 'b',
				tags: ['seo'],
				target_keyword: 'k',
				published_at: '2026-03-01',
				updated_at: '2026-03-02'
			})
		).toEqual({
			slug: 's',
			title: 't',
			excerpt: 'e',
			body: 'b',
			tags: ['seo'],
			targetKeyword: 'k',
			publishedAt: '2026-03-01',
			updatedAt: '2026-03-02'
		})
	})

	test('only Vercel builds or an explicit opt-in read the database', () => {
		expect(shouldLoadDatabasePosts({ VERCEL: '1' })).toBe(true)
		expect(shouldLoadDatabasePosts({ BLOG_DATABASE: '1' })).toBe(true)
		expect(shouldLoadDatabasePosts({ CI: 'true' })).toBe(false)
		expect(shouldLoadDatabasePosts({})).toBe(false)
	})
})
