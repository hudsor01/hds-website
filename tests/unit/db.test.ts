/**
 * Regression test locking the db mock-proxy no-op (NOOP-02).
 *
 * TEST_ENV (tests/setup.ts) omits POSTGRES_URL, so `hasNoDatabase` is true at
 * module load and the real `@/lib/db` export is the createMockDb() proxy. The
 * documented contract: every chained query resolves to [] and never throws
 * (CI / preview builds without a database still render). This test asserts that
 * contract so a future change that makes db throw or do real work without
 * POSTGRES_URL is caught.
 */
import { describe, expect, it } from 'vitest'
import { db } from '@/lib/db'

// Shapes are the chainable query-builder surface the proxy exposes; the proxy
// resolves every chain to [] regardless of args. The cast to `unknown` on each
// awaited value asserts the runtime contract without `any` (the proxy IS the
// behavior under test).
interface MockDbProxy {
	select: () => {
		from: (table: unknown) => { where: (clause: unknown) => unknown }
	}
	insert: (table: unknown) => { values: (rows: unknown) => unknown }
}

const realDb = db as unknown as MockDbProxy

describe('db mock proxy (no-op when POSTGRES_URL unset)', () => {
	it('exposes the createMockDb proxy when POSTGRES_URL is unset', () => {
		expect(realDb).toBeDefined()
	})

	it('resolves a bare select() to []', async () => {
		const result = (await realDb.select()) as unknown
		expect(result).toEqual([])
	})

	it('resolves a chained select().from().where() to [] (args ignored)', async () => {
		// The mock proxy ignores args; {} stands in for a table reference.
		const result = (await realDb.select().from({}).where({})) as unknown
		expect(result).toEqual([])
	})

	it('does not throw for an insert chain', async () => {
		const result = (await realDb.insert({}).values({})) as unknown
		expect(result).toEqual([])
	})
})
