/**
 * Read the homelab model's accepted posts (generated_blog_posts) for the
 * build. Runs once per Vercel build, so the site never queries the table
 * while serving a page.
 *
 * Only Vercel builds read it (VERCEL=1), or a local run that opts in with
 * BLOG_DATABASE=1. CI, tests and local builds compile content/blog alone, so
 * their output never depends on what the production database holds.
 */
import { neon } from '@neondatabase/serverless'
import { type GeneratedPost, generatedToParsed } from './generated'
import type { ParsedPost } from './lib'

export function shouldLoadDatabasePosts(
	env: Record<string, string | undefined> = process.env
): boolean {
	return env.VERCEL === '1' || env.BLOG_DATABASE === '1'
}

interface Row {
	slug: string
	title: string
	excerpt: string
	body: string
	tags: string[]
	target_keyword: string
	published_at: string
	updated_at: string
}

export function rowToPost(row: Row): GeneratedPost {
	return {
		slug: row.slug,
		title: row.title,
		excerpt: row.excerpt,
		body: row.body,
		tags: row.tags,
		targetKeyword: row.target_keyword,
		publishedAt: row.published_at,
		updatedAt: row.updated_at
	}
}

/**
 * Every stored generated post as a ParsedPost. Throws when the database is
 * unreachable: a build that silently dropped these posts would delete live
 * pages, while a failed build leaves the current deployment serving them.
 */
export async function loadDatabasePosts(
	url: string | undefined
): Promise<ParsedPost[]> {
	if (!url) {
		throw new Error(
			'blog:build needs POSTGRES_URL to read generated_blog_posts on Vercel'
		)
	}
	const sql = neon(url)
	const rows = (await sql`
		SELECT slug, title, excerpt, body, tags, target_keyword,
			published_at::text AS published_at, updated_at::text AS updated_at
		FROM generated_blog_posts
		ORDER BY published_at, slug
	`) as Row[]
	return rows.map(row => generatedToParsed(rowToPost(row)))
}
