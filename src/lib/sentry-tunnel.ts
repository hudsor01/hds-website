/**
 * Same-origin path the browser SDK posts its envelopes to and the server
 * SDK's serveTunnelIntegration answers. The CSP connect-src does not allow
 * direct Sentry ingest, so browser events only reach Sentry through it.
 * src/proxy.ts excludes it from its matcher by literal (Next needs a static
 * matcher), so keep the two in sync.
 */
export const SENTRY_TUNNEL_PATH = '/monitoring'
