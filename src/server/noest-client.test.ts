import { describe, expect, it, vi } from 'vitest'
import {
  createNoestOrders,
  countNoestValidationFailures,
  mapNoestTrackingStatus,
  NoestApiError,
  testNoestCredentials,
  requestNoestShipmentAction,
  validateNoestOrders,
} from './noest-client'

const credentials = { userGuid: 'user-guid', apiToken: 'secret-token' }

describe('NOEST client', () => {
  it('keeps credentials out of URLs and uses bearer authentication', async () => {
    const calls: Array<[RequestInfo | URL, RequestInit | undefined]> = []
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push([input, init])
      return new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })
    }
    await expect(testNoestCredentials(credentials, fetcher as typeof fetch)).resolves.toEqual({
      connected: true,
    })
    expect(String(calls[0][0])).toBe('https://app.noest-dz.com/api/public/get/wilayas')
    expect(calls[0][1]?.headers).toMatchObject({
      Authorization: 'Bearer secret-token',
    })
  })

  it('sends the user guid when creating orders', async () => {
    const calls: Array<[RequestInfo | URL, RequestInit | undefined]> = []
    const fetcher = async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push([input, init])
      return new Response(JSON.stringify({ success: true, passed: {} }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    await createNoestOrders(
      credentials,
      [
        {
          reference: 'TF-12345',
          client: 'Fahd',
          phone: '0550000000',
          adresse: 'Alger',
          wilaya_id: 16,
          commune: 'Alger Centre',
          montant: 3000,
          produit: 'Produit',
          type_id: 1,
          stop_desk: 0,
        },
      ],
      fetcher as typeof fetch,
    )
    expect(JSON.parse(String(calls[0][1]?.body))).toMatchObject({ user_guid: 'user-guid' })
  })

  it('maps tracking events to T-Flow shipment states', () => {
    expect(mapNoestTrackingStatus({ activity: [{ event_key: 'validation_reception' }] })).toBe(
      'in_transit',
    )
    expect(mapNoestTrackingStatus({ activity: [{ event_key: 'livre' }] })).toBe('delivered')
    expect(mapNoestTrackingStatus({ activity: [{ event_key: 'colis_suspendu' }] })).toBe(
      'exception',
    )
  })

  it('returns a typed API error', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ message: 'account_suspended' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    await expect(testNoestCredentials(credentials, fetcher)).rejects.toEqual(
      expect.objectContaining<Partial<NoestApiError>>({
        status: 403,
        message: 'account_suspended',
      }),
    )
  })

  it('blocks untrusted API hosts', async () => {
    await expect(
      testNoestCredentials({ ...credentials, baseUrl: 'https://example.com' }),
    ).rejects.toThrow('غير مسموح')
  })

  it('detects business rejection even when HTTP succeeds', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ success: false, errors: { tracking: ['Shipment cannot be returned'] } }),
          { headers: { 'Content-Type': 'application/json' } },
        ),
    )
    await expect(requestNoestShipmentAction(credentials, 'N-1', 'return', fetcher)).rejects.toThrow(
      'tracking: Shipment cannot be returned',
    )
  })

  it('keeps partial bulk results available to the caller', async () => {
    const body = {
      success: false,
      passed: { 'N-1': true },
      failed: { 'N-2': { tracking: ['Already validated'] } },
    }
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify(body), {
          headers: { 'Content-Type': 'application/json' },
        }),
    )
    await expect(validateNoestOrders(credentials, ['N-1', 'N-2'], fetcher)).resolves.toEqual(body)
  })

  it('counts explicit failures and missing validation acknowledgements', () => {
    expect(
      countNoestValidationFailures(['N-1', 'N-2', 'N-3'], {
        passed: { 'N-1': true },
        failed: { 'N-2': 'Rejected' },
      }),
    ).toBe(2)
    expect(countNoestValidationFailures(['N-1'], { passed: [] })).toBe(1)
    expect(
      countNoestValidationFailures(['N-1'], {
        passed: { 'N-1': { success: true } },
      }),
    ).toBe(0)
    expect(
      countNoestValidationFailures(['N-1'], {
        passed: { 'N-1': { success: false } },
      }),
    ).toBe(1)
  })

  it('preserves existing shipment state when all events are unknown', () => {
    expect(mapNoestTrackingStatus({ activity: [{ event_key: 'new_carrier_event' }] })).toBeNull()
    expect(mapNoestTrackingStatus({})).toBeNull()
  })

  it('uses carrier chronology rather than array order', () => {
    expect(
      mapNoestTrackingStatus({
        activity: [
          { event_key: 'upload', date: '2026-09-01T10:00:00Z' },
          { event_key: 'livre', date: '2026-09-03T10:00:00Z' },
          { event_key: 'validation_reception', date: '2026-09-02T10:00:00Z' },
        ],
      }),
    ).toBe('delivered')
  })

  it('allows an explicit new ready state to supersede older history', () => {
    expect(
      mapNoestTrackingStatus({
        activity: [
          { event_key: 'upload', date: '2026-09-03T10:00:00Z' },
          { event_key: 'livre', date: '2026-09-01T10:00:00Z' },
        ],
      }),
    ).toBe('ready')
  })
})
