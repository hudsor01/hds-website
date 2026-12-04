/**
 * Crawlers, headless browsers and HTTP tools. Rendering crawlers (Meta's
 * meta-externalagent and meta-webindexer above all) run the page's
 * JavaScript, so they send real-looking analytics beacons. Matching is on
 * fragments each one puts in its user agent; a real browser carries none of
 * them. A value wrapped in quotes is a hand-set header, never a browser.
 */
const BOT_USER_AGENT =
	/bot|crawl|spider|slurp|headless|lighthouse|externalagent|webindexer|facebookexternalhit|inspectiontool|curl|wget|python|node-fetch|axios|go-http-client|^bun\/|^"/i

export function isBotUserAgent(userAgent: string | null): boolean {
	if (!userAgent) {
		return true
	}
	return BOT_USER_AGENT.test(userAgent)
}
