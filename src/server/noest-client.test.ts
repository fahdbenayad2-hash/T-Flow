import { describe, expect, it, vi } from 'vitest'
import {
  createNoestOrders,
  mapNoestTrackingStatus,
  NoestApiError,
  testNoestCredentials,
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
})
