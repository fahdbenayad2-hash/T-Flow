import { describe, expect, it } from 'vitest'
import { buildDemoOrders } from './demo-orders'
import { ALL_STATUSES } from './sheet-mapping'
import { parseOrderDate } from './order-record'

describe('buildDemoOrders', () => {
  const now = new Date('2026-12-16T12:00:00Z')
  const orders = buildDemoOrders(now)

  it('builds a realistic sample with unique ids and rows', () => {
    expect(orders.length).toBeGreaterThan(20)
    expect(new Set(orders.map((o) => o.order_id)).size).toBe(orders.length)
    expect(new Set(orders.map((o) => o._row)).size).toBe(orders.length)
    expect(orders.every((o) => o._row >= 2)).toBe(true)
  })

  it('uses only known statuses and parseable dates', () => {
    for (const order of orders) {
      expect(ALL_STATUSES).toContain(order.status)
      expect(parseOrderDate(order.date)).not.toBeNull()
    }
  })

  it('keeps repeat buyers rare so the duplicate warning stays meaningful', () => {
    const counts = new Map<string, number>()
    for (const order of orders)
      counts.set(String(order.phone), (counts.get(String(order.phone)) ?? 0) + 1)
    const repeated = [...counts.values()].filter((n) => n > 1).length
    expect(repeated).toBeLessThanOrEqual(2)
  })
})
