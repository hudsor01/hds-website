/**
 * ErrorBoundary "Report Error" client behavior.
 *
 * The DefaultErrorFallback.reportError handler must transmit a real POST to
 * /api/error-report and give honest Sonner feedback: toast.success only when
 * the POST returns ok, toast.error on a non-ok response or a thrown fetch.
 * It must never claim a report was filed unless res.ok, and the alert() that
 * lied about it must be gone.
 *
 * We spy on the real sonner `toast` per test, stub `global.fetch` per case, click "Report Error", and flush the in-flight async
 * fetch with waitFor before asserting.
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import {
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	type Mock,
	type MockInstance,
	vi
} from 'vitest'
import { DefaultErrorFallback } from '@/components/utilities/ErrorBoundary'

// `@/lib/logger` is mocked in tests/setup.ts; read it through the module so
// the assertion sees the same spy the component imports.
async function currentLoggerError(): Promise<Mock> {
	const { logger } = await import('@/lib/logger')
	return logger.error as Mock
}

function renderFallback() {
	return render(
		<DefaultErrorFallback
			error={new Error('Boom')}
			resetErrorBoundary={() => {}}
		/>
	)
}

describe('ErrorBoundary reportError', () => {
	const originalFetch = globalThis.fetch
	let toastSuccess: MockInstance
	let toastError: MockInstance

	beforeEach(() => {
		// The global afterEach vi.restoreAllMocks() undoes these spies
		toastSuccess = vi.spyOn(toast, 'success').mockImplementation(() => 'id')
		toastError = vi.spyOn(toast, 'error').mockImplementation(() => 'id')
	})

	afterEach(() => {
		globalThis.fetch = originalFetch
	})

	it('shows a success toast and not an error toast when the POST is ok (Case A)', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: true
		}) as unknown as typeof fetch
		renderFallback()

		fireEvent.click(screen.getByText('Report Error'))

		await waitFor(() => {
			expect(toastSuccess).toHaveBeenCalledTimes(1)
		})
		expect(toastError).not.toHaveBeenCalled()
	})

	it('shows an error toast and no success toast when the POST is not ok (Case B)', async () => {
		global.fetch = vi.fn().mockResolvedValue({
			ok: false
		}) as unknown as typeof fetch
		renderFallback()

		fireEvent.click(screen.getByText('Report Error'))

		await waitFor(() => {
			expect(toastError).toHaveBeenCalledTimes(1)
		})
		expect(toastSuccess).not.toHaveBeenCalled()
	})

	it('shows an error toast and logs when the fetch rejects (Case C)', async () => {
		global.fetch = vi
			.fn()
			.mockRejectedValue(new Error('network')) as unknown as typeof fetch
		renderFallback()

		fireEvent.click(screen.getByText('Report Error'))

		await waitFor(() => {
			expect(toastError).toHaveBeenCalledTimes(1)
		})
		expect(await currentLoggerError()).toHaveBeenCalled()
		expect(toastSuccess).not.toHaveBeenCalled()
	})
})
