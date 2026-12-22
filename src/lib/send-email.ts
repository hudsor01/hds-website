import 'server-only'

import type { CreateEmailOptions } from 'resend'
import { getResendClient } from '@/lib/resend-client'

/**
 * Send one email, throwing when Resend rejects it.
 *
 * The Resend SDK resolves with `{ error }` for a refused send (quota, bad
 * recipient, unverified domain, network failure) instead of rejecting, so a
 * bare `await emails.send()` inside try/catch reads every failure as success.
 */
export async function sendEmail(payload: CreateEmailOptions): Promise<void> {
	const { error } = await getResendClient().emails.send(payload)
	if (error) {
		throw new Error(`Resend ${error.name}: ${error.message}`)
	}
}
