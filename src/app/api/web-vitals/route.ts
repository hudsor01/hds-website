/**
 * Web Vitals API
 * Stores Core Web Vitals metrics for performance monitoring
 */

import type { NextRequest } from 'next/server'
import { after } from 'next/server'
import { z } from 'zod'
import { withMutationGuards } from '@/lib/api/guards'
import {
	errorResponse,
	successResponse,
	validationErrorResponse
} from '@/lib/api/responses'
import { isBotUserAgent } from '@/lib/bot-user-agent'
import { db } from '@/lib/db'
import { logger } from '@/lib/logger'
import { webVitals } from '@/lib/schemas/analytics'

const WebVitalSchema = z.object({
	name: z.enum(['CLS', 'FCP', 'FID', 'INP', 'LCP', 'TTFB']),
	value: z.number(),
	rating: z.enum(['good', 'needs-improvement', 'poor']),
	delta: z.number(),
	id: z.string(),
	navigation_type: z.string().optional()
})

async function handleWebVitals(request: NextRequest) {
	try {
		const body = await request.json()
		const validation = WebVitalSchema.safeParse(body)

		if (!validation.success) {
			return validationErrorResponse(validation.error)
		}

		const validatedData = validation.data
		const userAgent = request.headers.get('user-agent')

		// Bot beacons were most of the table (3,457 of 7,076 rows in 28 days
		// were Meta's crawler alone) and skew the p75 the dashboard reports.
		// Acknowledge them the same way so a bot sees no difference.
		if (isBotUserAgent(userAgent)) {
			return successResponse()
		}

		const referer = request.headers.get('referer') || request.url

		// Defer the analytics write until after the response is sent — beacons
		// don't need a guaranteed ack and the client doesn't read the body.
		after(async () => {
			try {
				await db.insert(webVitals).values({
					name: validatedData.name,
					value: String(validatedData.value),
					rating: validatedData.rating || null,
					delta: String(validatedData.delta),
					navigationType: validatedData.navigation_type,
					url: referer,
					userAgent
				})
			} catch (dbError) {
				logger.error('Failed to store web vital:', dbError)
			}
		})

		return successResponse()
	} catch (error) {
		logger.error('Web vitals error:', error)
		return errorResponse('Internal server error', 500)
	}
}

// Browser beacons can't carry a CSRF token; fall back to same-origin only.
export const POST = withMutationGuards(handleWebVitals, {
	rateLimit: 'api',
	csrf: false,
	rateLimitLogLevel: 'debug'
})
