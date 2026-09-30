import type { ShipmentStatus } from '~/lib/delivery-simulator'
import { flattenCarrierErrors } from './carrier-errors'

export const NOEST_BASE_URL = 'https://app.noest-dz.com'
export const NOEST_CARRIER_LABEL = 'NOEST'
export const NOEST_MAX_BATCH_SIZE = 100

export interface NoestCredentials {
  userGuid: string
  apiToken: string
  baseUrl?: string
}

export interface NoestOrderInput {
  reference: string
  client: string
  phone: string
  phone_2?: string
  adresse: string
  wilaya_id: number
  commune: string
  montant: number
  remarque?: string
  produit: string
  type_id: 1 | 2 | 3
  poids?: number
  stop_desk: 0 | 1
  station_code?: string
  stock?: 0 | 1
  quantite?: string
  shop_name?: string
}

export interface NoestCreateResult {
  success: boolean
  tracking?: string
  reference?: string
  regional_hub_name?: string
  wilaya_rank?: number
  message?: string
  error?: string
  [key: string]: unknown
}

export interface NoestBulkResult<T = NoestCreateResult> {
  success?: boolean
  passed?: Record<string, T> | T[]
  failed?: Record<string, unknown> | unknown[]
  message?: string
}

export interface NoestTrackingInfo {
  OrderInfo?: Record<string, unknown>
  activity?: Array<Record<string, unknown>>
  deliveryAttempts?: Array<Record<string, unknown>>
}

export class NoestApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'NoestApiError'
  }
}

function safeBaseUrl(value = NOEST_BASE_URL) {
  const parsed = new URL(value)
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'app.noest-dz.com') {
    throw new Error('رابط NOEST API غير مسموح')
  }
  return parsed.toString().replace(/\/$/, '')
}

function readableApiMessage(body: unknown, status?: number) {
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 500)
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>
    const errors = flattenCarrierErrors(record.errors)
    if (errors) return errors
    for (const key of ['message', 'error', 'msg', 'detail']) {
      if (typeof record[key] === 'string' && record[key]) return String(record[key]).slice(0, 500)
    }
    const fields = flattenCarrierErrors(record)
    if (fields) return fields
    const first = Object.values(record).find((value) => typeof value === 'string')
    if (typeof first === 'string') return first.slice(0, 500)
  }
  return `NOEST API: ${status ?? 'خطأ غير معروف'}`
}

async function parseResponse(response: Response) {
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      return await response.json()
    } catch {
      return null
    }
  }
  return response.text()
}

async function noestRequest<T>(
  credentials: NoestCredentials,
  path: string,
  init: RequestInit = {},
  fetcher: typeof fetch = fetch,
) {
  const response = await fetcher(`${safeBaseUrl(credentials.baseUrl)}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${credentials.apiToken}`,
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
    signal: init.signal || AbortSignal.timeout(30_000),
  })
  const body = await parseResponse(response)
  if (!response.ok)
    throw new NoestApiError(readableApiMessage(body, response.status), response.status, body)
  if (body && typeof body === 'object' && 'success' in body && body.success === false) {
    // Bulk responses can legitimately contain both successes and failures.
    if (!('passed' in body) && !('failed' in body)) {
      throw new NoestApiError(readableApiMessage(body, response.status), response.status, body)
    }
  }
  return body as T
}

export async function testNoestCredentials(
  credentials: NoestCredentials,
  fetcher: typeof fetch = fetch,
) {
  await noestRequest(credentials, '/api/public/get/wilayas', {}, fetcher)
  return { connected: true as const }
}

export async function getNoestWilayas(
  credentials: NoestCredentials,
  fetcher: typeof fetch = fetch,
) {
  return noestRequest<Array<{ code: number | string; nom: string; is_active?: number | boolean }>>(
    credentials,
    '/api/public/get/wilayas',
    {},
    fetcher,
  )
}

export async function createNoestOrders(
  credentials: NoestCredentials,
  orders: NoestOrderInput[],
  fetcher: typeof fetch = fetch,
) {
  if (!orders.length || orders.length > NOEST_MAX_BATCH_SIZE) {
    throw new Error(`دفعة NOEST يجب أن تحتوي من 1 إلى ${NOEST_MAX_BATCH_SIZE} طلب`)
  }
  return noestRequest<NoestBulkResult>(
    credentials,
    '/api/public/create/orders',
    { method: 'POST', body: JSON.stringify({ user_guid: credentials.userGuid, orders }) },
    fetcher,
  )
}

export async function validateNoestOrders(
  credentials: NoestCredentials,
  trackings: string[],
  fetcher: typeof fetch = fetch,
) {
  if (!trackings.length || trackings.length > NOEST_MAX_BATCH_SIZE) {
    throw new Error(`تثبيت NOEST يجب أن يحتوي من 1 إلى ${NOEST_MAX_BATCH_SIZE} شحنة`)
  }
  return noestRequest<NoestBulkResult<NoestCreateResult | boolean>>(
    credentials,
    '/api/public/valid/orders',
    { method: 'POST', body: JSON.stringify({ user_guid: credentials.userGuid, trackings }) },
    fetcher,
  )
}

export async function getNoestTrackingInfo(
  credentials: NoestCredentials,
  trackings: string[],
  fetcher: typeof fetch = fetch,
) {
  return noestRequest<Record<string, NoestTrackingInfo>>(
    credentials,
    '/api/public/get/trackings/info',
    { method: 'POST', body: JSON.stringify({ trackings }) },
    fetcher,
  )
}

export async function getNoestLabel(
  credentials: NoestCredentials,
  tracking: string,
  fetcher: typeof fetch = fetch,
) {
  const response = await fetcher(
    `${safeBaseUrl(credentials.baseUrl)}/api/public/get/order/label?tracking=${encodeURIComponent(tracking)}`,
    {
      headers: { Authorization: `Bearer ${credentials.apiToken}`, Accept: 'application/pdf' },
      signal: AbortSignal.timeout(30_000),
    },
  )
  if (!response.ok) {
    const body = await parseResponse(response)
    throw new NoestApiError(readableApiMessage(body, response.status), response.status, body)
  }
  return response.arrayBuffer()
}

export async function requestNoestShipmentAction(
  credentials: NoestCredentials,
  tracking: string,
  action: 'new_attempt' | 'return',
  fetcher: typeof fetch = fetch,
) {
  const path = action === 'new_attempt' ? '/api/public/ask/new-tentative' : '/api/public/ask/return'
  return noestRequest<Record<string, unknown>>(
    credentials,
    path,
    { method: 'POST', body: JSON.stringify({ tracking }) },
    fetcher,
  )
}

function normalizedEventKey(activity: Record<string, unknown>) {
  return String(activity.event_key || activity.eventKey || activity.key || activity.event || '')
    .trim()
    .toLowerCase()
}

export function orderedNoestActivities(info: NoestTrackingInfo) {
  const activities = [...(info.activity || [])]
  const eventTime = (activity: Record<string, unknown>) => {
    for (const key of ['created_at', 'updated_at', 'event_date', 'date']) {
      const timestamp = Date.parse(String(activity[key] || ''))
      if (Number.isFinite(timestamp)) return timestamp
    }
    return 0
  }
  if (activities.some((activity) => eventTime(activity) > 0)) {
    activities.sort((left, right) => eventTime(right) - eventTime(left))
  }
  return activities
}

const DELIVERED_EVENTS = new Set(['livre', 'livred'])
const EXCEPTION_EVENTS = new Set([
  'livraison_echoue_recu',
  'colis_suspendu',
  'return_asked_by_customer',
  'return_asked_by_hub',
  'retour_dispatched_to_partenaires',
  'return_dispatched_to_partenaire',
  'colis_retour_transmit_to_partner',
  'return_validated_by_partener',
  'return_dispatched_to_warehouse',
])
const IN_TRANSIT_EVENTS = new Set([
  'validation_collect_colis',
  'validation_reception_admin',
  'validation_reception',
  'fdr_activated',
  'sent_to_redispatch',
  'pickedup',
  'pickup_picked_recu',
  'return_redispatched_to_livraison',
])

export function mapNoestTrackingStatus(info: NoestTrackingInfo): ShipmentStatus | null {
  for (const activity of orderedNoestActivities(info)) {
    const key = normalizedEventKey(activity)
    if (DELIVERED_EVENTS.has(key)) return 'delivered'
    if (EXCEPTION_EVENTS.has(key)) return 'exception'
    if (IN_TRANSIT_EVENTS.has(key)) return 'in_transit'
    if (key === 'upload' || key === 'customer_validation') return 'ready'
  }
  // Unknown carrier events must not reset a delivered/in-transit shipment.
  return null
}

export function countNoestValidationFailures(
  trackings: string[],
  result: NoestBulkResult<NoestCreateResult | boolean>,
) {
  return trackings.filter((tracking) => {
    if (result.failed && tracking in result.failed) return true
    const value = result.passed && !Array.isArray(result.passed) ? result.passed[tracking] : null
    return value !== true && !(value && typeof value === 'object' && value.success === true)
  }).length
}

export function noestFailureMessage(value: unknown) {
  return readableApiMessage(value)
}
