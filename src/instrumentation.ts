import * as Sentry from '@sentry/nextjs'
import { SENTRY_DATA_COLLECTION } from '@/lib/sentry-data-collection'
import { SENTRY_TUNNEL_PATH } from '@/lib/sentry-tunnel'

// No `release`: withSentryConfig injects the same build release (git SHA)
// into server and client bundles, matching the uploaded source maps.
//
// serveTunnelIntegration answers the browser SDK's tunnel posts and forwards
// only envelopes for this server DSN, so the tunnel is no open relay. On
// Vercel, withSentryConfig also generates app/sentry-tunnel/route.js at build
// and rewrites envelope posts to it.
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
