/**
 * API Route: Generated blog post intake
 * POST /api/blog/submit - one draft from the homelab model (n8n)
 *   201 -> { success: true, data: { slug, url, publishedAt, deploy } }
 *   409 -> a generated post already went live in the last 7 days
 *   422 -> the draft broke a rule; data.violations lists every one so the
 *          caller can regenerate with the reasons
 *
 * Auth via Bearer BLOG_SUBMIT_SECRET, a secret only this route accepts, so
 * the n8n workflow never holds ADMIN_SECRET. No CSRF (server-to-server).
 * An accepted draft is stored in generated_blog_posts dated today and a
 * production deploy is triggered; the build compiles it with content/blog,
 * so serving the post never queries the database.
 */
import type { NextRequest } from 'next/server'
import { BLOG_INDEX, BLOG_POSTS } from '@/lib/_generated/blog-posts'
import { withRateLimit } from '@/lib/api/rate-limit-wrapper'
import {
	errorResponse,
	successResponse,
	validationErrorResponse
} from '@/lib/api/responses'
import { validateBlogSubmitAuth } from '@/lib/auth/admin'
import {
	generatedTopics,
	latestGeneratedDay,
	storeGeneratedPost,
	triggerDeploy
} from '@/lib/generated-posts'
import { logger } from '@/lib/logger'
import { generatedPostSubmitSchema } from '@/lib/schemas/generated-posts'
import {
	GENERATED_CADENCE_DAYS,
	type GeneratedPost,
	siteLinkTargets,
	validateGenerated
} from '../../../../../scripts/blog/generated'

const DAY_MS = 24 * 60 * 60 * 1000

/** YYYY-MM-DD of `day` plus `days`, in UTC. */
function addDays(day: string, days: number): string {
	return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
		.toISOString()
		.slice(0, 10)
}

async function handleSubmit(request: NextRequest) {
	const authError = validateBlogSubmitAuth(request)
	if (authError) {
		return authError
	}

	let rawBody: unknown
	try {
		rawBody = await request.json()
	} catch {
		return errorResponse('Body must be JSON', 400)
	}
	const parsed = generatedPostSubmitSchema.safeParse(rawBody)
	if (!parsed.success) {
		return validationErrorResponse(parsed.error)
	}
	const { model, ...draft } = parsed.data

	try {
		const today = new Date().toISOString().slice(0, 10)
		const latest = await latestGeneratedDay()
		if (latest) {
			const nextAllowed = addDays(latest, GENERATED_CADENCE_DAYS)
			if (today < nextAllowed) {
				return errorResponse(
					`One generated post a week: the next is allowed on ${nextAllowed}`,
					409,
					{ latest, nextAllowed }
				)
			}
		}

		const post: GeneratedPost = {
			...draft,
			publishedAt: today,
			updatedAt: today
		}
		const existing = [
			...BLOG_INDEX.map(p => ({
				slug: p.slug,
				title: p.title,
				targetKeyword: p.targetKeyword ?? undefined
			})),
			...(await generatedTopics())
		]
		const violations = validateGenerated(
			post,
			existing,
			siteLinkTargets(BLOG_POSTS.map(p => p.slug))
		)
		if (violations.length > 0) {
			logger.info('Generated blog post rejected', {
				component: 'BlogSubmitAPI',
				action: 'reject',
				metadata: { slug: post.slug, rules: violations.map(v => v.rule) }
			})
			return errorResponse('Draft rejected', 422, {
				violations: violations.map(({ rule, message }) => ({ rule, message }))
			})
		}

		await storeGeneratedPost(post, model)
		const deploy = await triggerDeploy()
		logger.info('Generated blog post accepted', {
			component: 'BlogSubmitAPI',
			action: 'accept',
			metadata: { slug: post.slug, model, deploy }
		})
		return successResponse(
			{
				slug: post.slug,
				url: `/blog/${post.slug}`,
				publishedAt: today,
				deploy
			},
			'Accepted',
			201
		)
	} catch (error) {
		logger.error('Generated blog post intake failed', error)
		return errorResponse('Failed to store the post', 500)
	}
}

export const POST = withRateLimit(handleSubmit, 'contactFormApi')
