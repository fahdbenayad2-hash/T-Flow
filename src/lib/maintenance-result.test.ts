import { describe, expect, it } from 'vitest'
import { summarizeMaintenanceTask } from './maintenance-result'

describe('maintenance task reporting', () => {
  it('does not mark partially failed sheet sync as healthy', () => {
    expect(
      summarizeMaintenanceTask(
        {
          status: 'fulfilled',
          value: {
            results: [{ ok: true }, { ok: false }],
          },
        },
        'Failed',
      ).ok,
    ).toBe(false)
  })
  it('reports backup failures even when the outer promise resolves', () => {
    expect(
      summarizeMaintenanceTask({ status: 'fulfilled', value: { failed: 1 } }, 'Failed').ok,
    ).toBe(false)
  })
  it('reports an empty or completely successful run as healthy', () => {
    expect(
      summarizeMaintenanceTask({ status: 'fulfilled', value: { results: [] } }, 'Failed').ok,
    ).toBe(true)
  })
  it('preserves a rejected task error', () => {
    expect(
      summarizeMaintenanceTask(
        { status: 'rejected', reason: new Error('Expired token') },
        'Failed',
      ),
    ).toEqual({ ok: false, error: 'Expired token' })
  })
})
