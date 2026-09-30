import { describe, expect, it } from 'vitest'
import { flattenCarrierErrors } from './carrier-errors'

describe('carrier validation errors', () => {
  it('formats field errors returned by NOEST', () => {
    expect(flattenCarrierErrors({ phone: ['Invalid phone'], commune: 'Required' })).toBe(
      'phone: Invalid phone | commune: Required',
    )
  })
  it('supports structured ZR errors and null entries', () => {
    expect(
      flattenCarrierErrors([null, { description: 'Bad address' }, { message: 'Bad phone' }]),
    ).toBe('Bad address | Bad phone')
    expect(flattenCarrierErrors(null)).toBeNull()
    expect(flattenCarrierErrors({})).toBeNull()
  })
  it('bounds displayed errors', () => {
    expect(flattenCarrierErrors({ phone: 'x'.repeat(1000) })?.length).toBe(500)
  })
})
