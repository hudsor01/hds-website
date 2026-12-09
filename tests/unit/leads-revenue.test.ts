/**
 * Lead -> sale revenue reporting.
 *  - markLeadWonSchema: coerces + validates the closed-deal value (pure).
 *  - markLeadWon: writes status='won' + deal_value (numeric->string) + won_at.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { markLeadWon } from '@/lib/admin/leads-queries'
import { markLeadWonSchema } from '@/lib/schemas/admin-leads'

const UUID = '11111111-1111-4111-8111-111111111111'

const dbState = vi.hoisted(() => ({
	capturedSet: undefined as Record<string, unknown> | undefined,
	returnedRow: null as unknown
}))

vi.mock('@/lib/db', () => ({
	db: {
		select: vi.fn(() => ({
			from: vi.fn(() => ({
				where: vi.fn(() => ({
					limit: vi.fn(async () => [])
				})),
				orderBy: vi.fn(async () => []),
				limit: vi.fn(async () => [])
			}))
		})),
		insert: vi.fn(() => ({
			values: vi.fn(() => ({
				returning: vi.fn(async () => [])
			}))
		})),
		update: vi.fn(() => ({
			set: vi.fn((payload: Record<string, unknown>) => {
				dbState.capturedSet = payload
				return {
					where: vi.fn(() => ({
						returning: vi.fn(async () =>
							dbState.returnedRow ? [dbState.returnedRow] : []
						)
					}))
				}
			})
		})),
		delete: vi.fn(() => ({ where: vi.fn(async () => []) }))
	}
}))

describe('markLeadWonSchema', () => {
	it('coerces a numeric-string deal value and accepts a positive amount', () => {
		const r = markLeadWonSchema.safeParse({ id: UUID, dealValue: '4500' })
		expect(r.success).toBe(true)
		if (r.success) {
			expect(r.data.dealValue).toBe(4500)
		}
	})

	it('rejects zero / negative / non-numeric deal values', () => {
		expect(
			markLeadWonSchema.safeParse({ id: UUID, dealValue: '0' }).success
		).toBe(false)
		expect(
			markLeadWonSchema.safeParse({ id: UUID, dealValue: '-10' }).success
		).toBe(false)
		expect(
			markLeadWonSchema.safeParse({ id: UUID, dealValue: 'abc' }).success
		).toBe(false)
	})

	it('rejects a malformed lead id', () => {
		expect(
			markLeadWonSchema.safeParse({ id: 'not-a-uuid', dealValue: '100' })
				.success
		).toBe(false)
	})
})

describe('markLeadWon', () => {
	beforeEach(() => {
		dbState.capturedSet = undefined
		dbState.returnedRow = null
	})

	it("sets status='won', stringified deal_value, and won_at; returns the row", async () => {
		const row = { id: 'lead-1', status: 'won', dealValue: '4500' }
		dbState.returnedRow = row
		const result = await markLeadWon('lead-1', 4500)
		expect(result).toEqual(row)
		expect(dbState.capturedSet?.status).toBe('won')
		// numeric column maps to a string in Drizzle
		expect(dbState.capturedSet?.dealValue).toBe('4500')
		expect(dbState.capturedSet?.wonAt).toBeInstanceOf(Date)
	})

	it('returns null when no row matches (lead not found)', async () => {
		const result = await markLeadWon('missing', 100)
		expect(result).toBeNull()
	})
})
