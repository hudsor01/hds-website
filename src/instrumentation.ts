import * as Sentry from '@sentry/nextjs'
import { SENTRY_DATA_COLLECTION } from '@/lib/sentry-data-collection'
import { SENTRY_TUNNEL_PATH } from '@/lib/sentry-tunnel'

// No `release`: withSentryConfig injects the same build release (git SHA)
// into server and client bundles, matching the uploaded source maps.
//
// The managed tunnel forwards only envelopes for this server DSN, so it is no
// open relay. On Vercel (production), withSentryConfig generates
// app/sentry-tunnel/route.js at build and rewrites envelope posts to it; that
// route answers them on the Bun runtime too. Off Vercel,
// serveTunnelIntegration answers them by hooking node:http, which works under
// Node (`next start`) but not under Bun's node:http (`bun --bun next start`),
// where tunnel posts fall through to the app's 404.
export async function register() {
	if (!process.env.SENTRY_DSN) {
		return
	}

	if (process.env.NEXT_RUNTIME === 'nodejs') {
		Sentry.init({
			dsn: process.env.SENTRY_DSN,
			environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
			tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
			dataCollection: SENTRY_DATA_COLLECTION,
			integrations: [
				Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL_PATH })
			],
			enabled: process.env.NODE_ENV !== 'test'
		})
	}

	if (process.env.NEXT_RUNTIME === 'edge') {
		Sentry.init({
			dsn: process.env.SENTRY_DSN,
			environment: process.env.VERCEL_ENV || process.env.NODE_ENV,
			tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
			dataCollection: SENTRY_DATA_COLLECTION,
			integrations: [
				Sentry.serveTunnelIntegration({ path: SENTRY_TUNNEL_PATH })
			],
			enabled: process.env.NODE_ENV !== 'test'
		})
	}
}

export const onRequestError = Sentry.captureRequestError
