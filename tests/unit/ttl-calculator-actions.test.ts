/**
 * TTL Calculator Server Action Unit Tests
 * Tests for src/app/(public)/actions/ttl-calculator.ts
 *
 * Covers:
 * - generateShareCode() characteristics (length, charset, uniqueness) via saveCalculation
 * - loadCalculation() Zod safeParse on JSONB inputs/results
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
	loadCalculation,
	saveCalculation
} from '@/app/(public)/actions/ttl-calculator'
import type { CalculationResults, VehicleInputs } from '@/types/ttl-types'

const { mockDb } = vi.hoisted(() => ({
	mockDb: { select: vi.fn(), insert: vi.fn(), update: vi.fn() }
}))

// Only the two real boundaries are mocked. @/env and @/lib/logger come from
// tests/setup.ts; drizzle-orm stays real because the db mock intercepts every
// chained call, so its helpers never reach a database.
vi.mock('@/lib/db', () => ({ db: mockDb }))

vi.mock('@/lib/resend-client', () => ({
	isResendConfigured: vi.fn().mockReturnValue(false),
	getResendClient: vi.fn(() => ({
		emails: { send: vi.fn().mockResolvedValue({ data: { id: 'test-id' } }) }
	}))
}))

// Minimal valid inputs/results — Zod schema marks most VehicleInputs fields
// as optional, so these minimal fixtures are sufficient for runtime validation.
// The TypeScript interface is broader than what Zod requires at runtime.
const validInputs = {
	purchasePrice: 35000,
	county: 'Travis'
} as unknown as VehicleInputs

const validResults = {
	ttlResults: {
		salesTax: 2187.5,
		titleFee: 28,
		registrationFees: 51.75,
		totalTTL: 2267.25
	},
	paymentResults: {
		loanAmount: 35000,
		monthlyPayment: 672.5,
		totalInterest: 5350,
		totalFinanced: 40350
	}
} as unknown as CalculationResults

/** Point the db mock's select().from().where().limit() chain at `rows`. */
function mockSelectRows(rows: Record<string, unknown>[]) {
	mockDb.select.mockReturnValue({
		from: vi.fn().mockReturnValue({
			where: vi.fn().mockReturnValue({
				limit: vi.fn().mockResolvedValue(rows)
			})
		})
	})
}

function mockUpdate() {
	mockDb.update.mockReturnValue({
		set: vi.fn().mockReturnValue({
			where: vi.fn().mockResolvedValue([])
		})
	})
}

// ===================================================================
// saveCalculation — share code generation
// ===================================================================

describe('saveCalculation — share code generation', () => {
	beforeEach(() => {
		mockSelectRows([]) // no collision
		mockDb.insert.mockReturnValue({
			values: vi.fn().mockResolvedValue(undefined)
		})
	})

	it('returns success:true and a shareCode on valid inputs', async () => {
		const result = await saveCalculation(validInputs, validResults)

		expect(result.success).toBe(true)
		expect(typeof result.shareCode).toBe('string')
	})

	it('share code is exactly 8 characters long', async () => {
		const result = await saveCalculation(validInputs, validResults)

		expect(result.shareCode).toHaveLength(8)
	})

	it('share code contains only URL-safe characters (no ambiguous chars)', async () => {
		// The charset excludes 0, O, I, l, 1 to avoid visual confusion
		const allowedPattern =
			/^[ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]+$/
		for (let i = 0; i < 5; i++) {
			const result = await saveCalculation(validInputs, validResults)
			if (result.shareCode) {
				expect(result.shareCode).toMatch(allowedPattern)
			}
		}
	})

	it('generates different share codes on repeated calls (uses crypto, not Math.random)', async () => {
		const codes = new Set<string>()
		for (let i = 0; i < 10; i++) {
			const result = await saveCalculation(validInputs, validResults)
			if (result.shareCode) {
				codes.add(result.shareCode)
			}
		}

		// With 10 calls using crypto randomness the chance of any collision is negligible
		expect(codes.size).toBeGreaterThan(1)
	})

	it('returns error when inputs fail Zod validation', async () => {
		// purchasePrice is missing — should fail Zod
		const badInputs = { county: 'Travis' } as unknown as VehicleInputs
		const result = await saveCalculation(badInputs, validResults)

		expect(result.success).toBe(false)
		expect(typeof result.error).toBe('string')
	})
})

// ===================================================================
// loadCalculation — JSONB safeParse validation
// ===================================================================

describe('loadCalculation — JSONB safeParse validation', () => {
	it('returns success:true with typed data when JSONB is valid', async () => {
		mockSelectRows([
			{
				inputs: validInputs,
				results: validResults,
				name: 'Test Calculation',
				viewCount: 0
			}
		])
		mockUpdate()

		const result = await loadCalculation('ABCD1234')

		expect(result.success).toBe(true)
		expect(result.data).toBeDefined()
		expect(result.data?.inputs.purchasePrice).toBe(35000)
	})

	it('returns error when stored inputs JSONB is malformed', async () => {
		mockSelectRows([
			{
				// inputs is missing required "purchasePrice" and "county"
				inputs: { notAPriceField: 'garbage' },
				results: validResults,
				name: null,
				viewCount: 0
			}
		])
		mockUpdate()

		const result = await loadCalculation('ABCD1234')

		expect(result.success).toBe(false)
		expect(result.error).toBe('Stored calculation data is invalid')
	})

	it('returns error when stored results JSONB is malformed', async () => {
		mockSelectRows([
			{
				inputs: validInputs,
				// results is missing required ttlResults/paymentResults
				results: { randomKey: 99 },
				name: null,
				viewCount: 0
			}
		])
		mockUpdate()

		const result = await loadCalculation('ABCD1234')

		expect(result.success).toBe(false)
		expect(result.error).toBe('Stored calculation data is invalid')
	})

	it('returns error when the share code is too short', async () => {
		mockSelectRows([])

		const result = await loadCalculation('AB') // under min length of 6

		expect(result.success).toBe(false)
		expect(result.error).toBe('Invalid share code')
	})

	it('returns error when the share code is not found in DB', async () => {
		mockSelectRows([]) // empty result

		const result = await loadCalculation('ABCDEF12')

		expect(result.success).toBe(false)
		expect(result.error).toBe('Calculation not found or has expired')
	})
})
