import type { NoestCreateResult } from './noest-client'

/** NOEST's documented positional results use zero-based indices. */
export function matchNoestCreatedOrders<T>(
  items: T[],
  referenceOf: (item: T) => string,
  passed: Record<string, NoestCreateResult> | NoestCreateResult[] = {},
) {
  const byReference = new Map(items.map((item) => [referenceOf(item), item]))
  const usedItems = new Set<T>()
  const usedTrackings = new Set<string>()
  return Object.entries(passed).flatMap(([key, value]) => {
    if (!value || value.success === false || !value.tracking?.trim()) return []
    const reference = value.reference?.trim()
    const item = reference
      ? byReference.get(reference)
      : byReference.get(key) || (/^(0|[1-9]\d*)$/.test(key) ? items[Number(key)] : undefined)
    const tracking = value.tracking.trim()
    if (!item || usedItems.has(item) || usedTrackings.has(tracking)) return []
    usedItems.add(item)
    usedTrackings.add(tracking)
    return [{ item, tracking }]
  })
}
