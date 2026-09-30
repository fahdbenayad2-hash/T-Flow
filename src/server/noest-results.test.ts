import { describe, expect, it } from 'vitest'
import { matchNoestCreatedOrders } from './noest-results'

const items = [{ reference: 'A' }, { reference: 'B' }]
const referenceOf = (item: (typeof items)[number]) => item.reference

describe('NOEST shipment attribution', () => {
  it('matches a success array by its zero-based position', () => {
    expect(
      matchNoestCreatedOrders(items, referenceOf, [
        { success: true, tracking: 'N-A' },
        { success: true, tracking: 'N-B' },
      ]).map(({ item, tracking }) => [item.reference, tracking]),
    ).toEqual([
      ['A', 'N-A'],
      ['B', 'N-B'],
    ])
  })
  it('prioritizes references when success results are reordered', () => {
    expect(
      matchNoestCreatedOrders(items, referenceOf, [
        { success: true, reference: 'B', tracking: 'N-B' },
      ])[0]?.item,
    ).toBe(items[1])
  })
  it('does not attribute foreign references or out-of-range indices to another order', () => {
    expect(
      matchNoestCreatedOrders(items, referenceOf, {
        '0': { success: true, reference: 'FOREIGN', tracking: 'N-X' },
        '2': { success: true, tracking: 'N-Y' },
      }),
    ).toEqual([])
  })
  it('deduplicates repeated order references and tracking numbers', () => {
    expect(
      matchNoestCreatedOrders(items, referenceOf, [
        { success: true, reference: 'A', tracking: 'N-A' },
        { success: true, reference: 'A', tracking: 'N-B' },
        { success: true, reference: 'B', tracking: 'N-A' },
      ]),
    ).toHaveLength(1)
  })
})
