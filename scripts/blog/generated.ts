/**
 * Posts written by the homelab model: the strict gate they pass before they
 * are stored (/api/blog/submit) and the mapping from a stored row to the
 * ParsedPost shape the build compiles (scripts/blog/build.ts).
 *
 * A file post is reviewed by a person before it merges, so most quality rules
 * in validatePost only warn. Nobody reviews a generated post, so this gate
 * turns those nudges into errors and adds the rules a local model breaks:
 * invented clients and numbers, prices, links to pages that do not exist and
 * topics the blog already covers.
 */

import { Marked } from 'marked'
import { BLOG_TAGS } from '@/lib/constants/blog'
import { ROUTES, TOOL_ROUTES } from '@/lib/constants/routes'
import { SERVICES } from '@/lib/constants/services'
import { LOCATIONS } from '@/lib/locations'
import { type ParsedPost, type Violation, validatePost } from './lib'
import { countCommaBeforeAnd, findAiTells } from './voice'

/** Every generated post is published under the site's one author. */
export const GENERATED_AUTHOR = 'richard-hudson'

/** Minimum days between two generated posts (one a week). */
export const GENERATED_CADENCE_DAYS = 7

export interface GeneratedPost {
	slug: string
	title: string
	excerpt: string
	body: string
	tags: string[]
	targetKeyword: string
	/** YYYY-MM-DD */
	publishedAt: string
	/** YYYY-MM-DD */
	updatedAt: string
}

/** A post the new one must not duplicate. */
export interface ExistingPost {
	slug: string
	title: string
	targetKeyword?: string
}

/** A stored generated post in the shape the build and validator take. */
export function generatedToParsed(post: GeneratedPost): ParsedPost {
	return {
		file: `${post.slug}.md`,
		slug: post.slug,
		source: 'database',
		body: post.body.trim(),
		data: {
			title: post.title,
			slug: post.slug,
			excerpt: post.excerpt,
			targetKeyword: post.targetKeyword,
			tags: post.tags,
			author: GENERATED_AUTHOR,
			publishedAt: post.publishedAt,
			updatedAt: post.updatedAt,
			published: true
		}
	}
}

/**
 * Every internal path a generated post may link to: the fixed pages, each
 * tool, service and location page, every tag page and the given live posts.
 */
export function siteLinkTargets(postSlugs: Iterable<string>): Set<string> {
	const paths = new Set<string>([
		...Object.values(ROUTES),
		...Object.values(TOOL_ROUTES),
		...SERVICES.map(s => `/services/${s.slug}`),
		...LOCATIONS.map(l => `/locations/${l.slug}`),
		...BLOG_TAGS.map(t => `/blog/tag/${t.slug}`)
	])
	for (const slug of postSlugs) {
		paths.add(`/blog/${slug}`)
	}
	return paths
}

const CTA_PATH_RE = /^\/(?:contact|tools)(?:\/|$)/
const H2_RE = /(^|\n)##\s/

/** Our own published figures, the only numbers a post may claim. */
const ALLOWED_FIGURES =
	/\$3\.7\s?M\b|(?<![\d.,])2,200\s?(?:%|percent\b)|(?<![\d.,])95\s?(?:%|percent\b)|\bninety-five percent\b/gi
const DOLLAR_RE = /\$\s?\d/
const PERCENT_RE = /\d\s?%|\d\s?percent\b/i
/**
 * A specific count of time, people or results ("20 hours a week", "40 leads").
 * The model invents these as facts, so a generated post may not state one.
 */
const QUANTITY_RE =
	/\b\d[\d,.]*\+?\s*(?:to\s+\d[\d,.]*\s*)?(?:hours?|hrs|minutes?|days?|weeks?|months?|years?|customers?|clients?|leads?|calls?|jobs?|bookings?|sales|visitors?|reviews?|times)\b/i
/**
 * The same claims with the number spelled out ("twenty percent", "fifty
 * leads"). "One" is left out: "one call" and "one place" are plain English.
 */
const NUMBER_WORD =
	'(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|dozen)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine|hundred|thousand))?'
const WORD_PERCENT_RE = new RegExp(`\\b${NUMBER_WORD}\\s+percent\\b`, 'i')
const WORD_QUANTITY_RE = new RegExp(
	`\\b${NUMBER_WORD}\\s+(?:more\\s+|extra\\s+|new\\s+)?(?:hours?|minutes?|days?|weeks?|months?|years?|customers?|clients?|leads?|calls?|jobs?|bookings?|sales|visitors?|reviews?|times)\\b`,
	'i'
)

/** Phrasings of a client story or first-hand result the model invents. */
const ANECDOTE_RES: readonly RegExp[] = [
	/\b(?:one|a|my|our)\s+(?:of\s+(?:my|our)\s+)?clients?\b/i,
	/\bI\s+(?:watched|helped|saw\s+a|worked\s+with\s+a)\b/i,
	/\bwe\s+(?:helped|built\s+for|worked\s+with\s+a)\b/i,
	/\b(?:last|this)\s+(?:year|month|week|spring|summer|fall|winter),?\s+(?:a|one|my)\b/i,
	/\bI\s+(?:see|hear|get)\s+(?:this|it|that)\b[^.!?]{0,60}\bevery\s+(?:day|week|month)\b/i,
	/\b(?:the|an?|every)\s+owners?\s+(?:tells?|told|says?|said)\s+me\b/i,
	/\b(?:clients?|customers?|owners?)\s+(?:always\s+)?(?:tell|ask)\s+me\b/i,
	// Track-record claims: Richard's only stated results are the revenue
	// operations figures, so "I have seen", "for years" or "the results are
	// consistent" invent experience the reader cannot check.
	/\bI(?:'ve|\s+have)\s+(?:seen|watched|noticed)\b/i,
	/\bI\s+see\s+(?:this|it|that)\s+(?:all\s+the\s+time|constantly|often|a\s+lot|again\s+and\s+again)\b/i,
	/\bI(?:'ve|\s+have)\s+(?:done|been\s+doing)\s+this\s+(?:for|many|hundreds|dozens)\b/i,
	/\bI(?:'ve|\s+have)\s+(?:got\s+)?the\s+(?:data|results|numbers|track\s+record|receipts)\b/i,
	/\bresults\s+(?:are|have\s+been)\s+(?:consistent|proven)\b/i,
	/\bin\s+my\s+experience\b/i,
	/\btime\s+(?:and|after)\s+(?:time|again)\b|\bagain\s+and\s+again\b/i,
	/\b(?:every|most|many)\s+(?:clients?|customers?|businesses|owners)\s+I\s+(?:work|worked|talk|talked|build|built|meet|met)\b/i,
	/\b(?:a|one)\s+(?:Dallas|Fort Worth|Arlington|Lewisville|Plano|Frisco|Irving|Denton)[\w\s-]{0,40}?\s(?:owner|company|business|shop|practice|firm)\s+(?:I|we)\b/i
]

/** Sentences this long that appear twice read as filler. */
const REPEAT_MIN_CHARS = 25

/** Every sentence (normalized) that the body uses more than once. */
function repeatedSentences(body: string): string[] {
	const seen = new Set<string>()
	const repeated = new Set<string>()
	const text = body
		.replace(/^#+\s.*$/gm, ' ')
		.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
	for (const raw of text.split(/(?<=[.!?])\s+/)) {
		const sentence = raw.trim().toLowerCase().replace(/\s+/g, ' ')
		if (sentence.length < REPEAT_MIN_CHARS) {
			continue
		}
		if (seen.has(sentence)) {
			repeated.add(sentence)
		}
		seen.add(sentence)
	}
	return [...repeated]
}

/**
 * The words around the first match of `re`, so a rejection names the exact
 * phrase and the model can fix it in place instead of rewriting the post.
 */
function quoted(text: string, re: RegExp): string | null {
	const match = re.exec(text)
	if (!match) {
		return null
	}
	const start = Math.max(0, text.lastIndexOf(' ', match.index - 20) + 1)
	const endSpace = text.indexOf(' ', match.index + match[0].length + 20)
	const end = endSpace === -1 ? text.length : endSpace
	return text.slice(start, end).replace(/\s+/g, ' ').trim()
}

/** Lowercase words of 3+ letters, for a rough topic overlap score. */
function words(text: string): Set<string> {
	return new Set(text.toLowerCase().match(/[a-z]{3,}/g) ?? [])
}

function overlap(a: Set<string>, b: Set<string>): number {
	let shared = 0
	for (const w of a) {
		if (b.has(w)) {
			shared++
		}
	}
	const union = a.size + b.size - shared
	return union === 0 ? 0 : shared / union
}

/** True when `phrase` appears in `text` as whole words. */
function containsPhrase(text: string, phrase: string): boolean {
	const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
	return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(text)
}

/** Titles this close are the same topic for a reader and for Google. */
const TITLE_OVERLAP_LIMIT = 0.6

/** A single-slash site path with no query, fragment or trailing slash. */
const INTERNAL_PATH_RE = /^\/(?!\/)[^?#\\\s]*$/

/**
 * Every link in the body as the renderer sees it: marked lexes the markdown
 * (inline, reference-style and autolinks alike) and each link token's href is
 * checked. Raw HTML and images are reported separately and rejected
 * outright, so nothing that loads or links a URL reaches the page without
 * passing through this list.
 */
function bodyLinks(body: string): {
	internal: string[]
	other: string[]
	html: boolean
	images: number
} {
	const internal: string[] = []
	const other: string[] = []
	let html = false
	let images = 0
	const md = new Marked()
	md.walkTokens(md.lexer(body), token => {
		if (token.type === 'html') {
			html = true
		} else if (token.type === 'image') {
			images++
		} else if (token.type === 'link') {
			const href = token.href.trim()
			const path = href.length > 1 ? href.replace(/\/$/, '') : href
			if (INTERNAL_PATH_RE.test(path)) {
				internal.push(path)
			} else {
				other.push(href)
			}
		}
	})
	return { internal, other, html, images }
}

/**
 * Every rule a generated post breaks, all errors. `existing` is every post
 * already on the blog or scheduled; `linkTargets` comes from siteLinkTargets.
 */
export function validateGenerated(
	post: GeneratedPost,
	existing: readonly ExistingPost[],
	linkTargets: ReadonlySet<string>
): Violation[] {
	const v: Violation[] = []
	const err = (rule: string, message: string): void => {
		v.push({ rule, message, severity: 'error' })
	}

	const parsed = generatedToParsed(post)
	for (const x of validatePost(parsed)) {
		if (x.severity === 'error') {
			v.push(x)
		}
	}

	const text = `${post.title}\n${post.excerpt}\n${post.body}`
	if (post.title.length > 60) {
		err('GEN-title', `title is ${post.title.length} chars (max 60)`)
	}
	if (post.excerpt.length < 120 || post.excerpt.length > 160) {
		err('GEN-excerpt', `excerpt is ${post.excerpt.length} chars (120 to 160)`)
	}
	if (!post.targetKeyword.trim()) {
		err('GEN-keyword', 'targetKeyword is empty')
	}
	if (!H2_RE.test(post.body)) {
		err('GEN-structure', 'no H2 section')
	}

	const repeats = repeatedSentences(post.body)
	if (repeats.length > 0) {
		err(
			'GEN-repetition',
			`repeats ${repeats.length} sentence(s), such as "${repeats[0]}"`
		)
	}

	const tells = findAiTells(text)
	if (tells.length > 0) {
		err('GEN-voice', `AI tell-tale phrases: ${tells.join(', ')}`)
	}
	const commaAnd = countCommaBeforeAnd(`${post.excerpt} ${post.body}`)
	if (commaAnd > 0) {
		err('GEN-voice', `${commaAnd}x comma before "and"`)
	}

	const claims = text.replace(ALLOWED_FIGURES, '')
	const dollar = quoted(claims, DOLLAR_RE)
	if (dollar) {
		err(
			'GEN-fabrication',
			`states a dollar amount: "${dollar}" (no prices or invented costs)`
		)
	}
	const percent = quoted(claims, PERCENT_RE) ?? quoted(claims, WORD_PERCENT_RE)
	if (percent) {
		err(
			'GEN-fabrication',
			`states a percentage: "${percent}" (no invented statistics)`
		)
	}
	const quantity = claims.match(QUANTITY_RE) ?? claims.match(WORD_QUANTITY_RE)
	if (quantity) {
		err(
			'GEN-fabrication',
			`states a specific quantity as fact: "${quantity[0]}" (write it without the number)`
		)
	}
	for (const re of ANECDOTE_RES) {
		const hit = text.match(re)
		if (hit) {
			err(
				'GEN-fabrication',
				`reads as a client story or first-hand result: "${hit[0]}"`
			)
		}
	}

	const { internal, other, html, images } = bodyLinks(post.body)
	if (html) {
		err('GEN-html', 'raw HTML is not allowed; write markdown only')
	}
	if (images > 0) {
		err('GEN-html', `${images} image(s); generated posts carry no images`)
	}
	if (other.length > 0) {
		err(
			'GEN-links',
			`only internal site paths are allowed, got: ${other.join(', ')}`
		)
	}
	const unknown = internal.filter(path => !linkTargets.has(path))
	if (unknown.length > 0) {
		err('GEN-links', `links to pages that do not exist: ${unknown.join(', ')}`)
	}
	if (new Set(internal).size < 2) {
		err(
			'GEN-links',
			`${new Set(internal).size} distinct internal links (min 2)`
		)
	}
	if (!internal.some(path => CTA_PATH_RE.test(path))) {
		err('GEN-links', 'no link to /contact or a /tools page')
	}

	const keyword = post.targetKeyword.trim().toLowerCase()
	const titleWords = words(post.title)
	for (const other of existing) {
		if (other.slug === post.slug) {
			err('GEN-duplicate', `slug ${post.slug} is already taken`)
		}
		const otherKeyword = other.targetKeyword?.trim().toLowerCase()
		if (
			keyword &&
			otherKeyword &&
			(otherKeyword === keyword ||
				containsPhrase(otherKeyword, keyword) ||
				containsPhrase(keyword, otherKeyword))
		) {
			err(
				'GEN-duplicate',
				`/blog/${other.slug} already targets "${otherKeyword}", which overlaps "${keyword}"`
			)
		}
		const score = overlap(titleWords, words(other.title))
		if (score >= TITLE_OVERLAP_LIMIT) {
			err(
				'GEN-duplicate',
				`title overlaps /blog/${other.slug} ("${other.title}") at ${score.toFixed(2)}`
			)
		}
	}
	return v
}
