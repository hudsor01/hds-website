/**
 * Storage and publishing for posts the homelab model writes (see
 * /api/blog/submit). The site reads generated_blog_posts only at build time
 * (scripts/blog/db-posts.ts), never while serving a page.
 */
import 'server-only'
import { desc } from 'drizzle-orm'
import { env } from '@/env'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { generatedBlogPosts } from '@/lib/schemas/generated-posts'
import type { ExistingPost, GeneratedPost } from '../../scripts/blog/generated'

/** The most recent generated post's YYYY-MM-DD day, or null when none. */
export async function latestGeneratedDay(): Promise<string | null> {
	const [row] = await db
		.select({ publishedAt: generatedBlogPosts.publishedAt })
		.from(generatedBlogPosts)
		.orderBy(desc(generatedBlogPosts.publishedAt))
		.limit(1)
	return row?.publishedAt ?? null
}

/**
 * Every stored generated post as a duplicate-check entry. Covers posts stored
 * since the running build, which the build's BLOG_INDEX does not list yet.
 */
export async function generatedTopics(): Promise<ExistingPost[]> {
	const rows = await db
		.select({
			slug: generatedBlogPosts.slug,
			title: generatedBlogPosts.title,
			targetKeyword: generatedBlogPosts.targetKeyword
		})
		.from(generatedBlogPosts)
	return rows
}

export async function storeGeneratedPost(
	post: GeneratedPost,
	model: string | undefined
): Promise<void> {
	await db.insert(generatedBlogPosts).values({
		slug: post.slug,
		title: post.title,
		excerpt: post.excerpt,
		body: post.body,
		tags: post.tags,
		targetKeyword: post.targetKeyword,
		publishedAt: post.publishedAt,
		updatedAt: post.updatedAt,
		model: model ?? null
	})
}

export type DeployResult = 'triggered' | 'not-configured' | 'failed'

/**
 * Start a production build so the stored post goes live now. A failure is
 * logged, not thrown: the post is stored and the next deploy (at the latest
 * the daily scheduled-posts run) compiles it.
 */
export async function triggerDeploy(): Promise<DeployResult> {
	if (!env.VERCEL_DEPLOY_HOOK_URL) {
		return 'not-configured'
	}
	try {
		const response = await fetch(env.VERCEL_DEPLOY_HOOK_URL, { method: 'POST' })
		if (!response.ok) {
			logger.error('Deploy hook rejected the generated post rebuild', {
				status: response.status
			})
			return 'failed'
		}
		return 'triggered'
	} catch (error) {
		logger.error('Deploy hook call failed for a generated post', error)
		return 'failed'
	}
}
