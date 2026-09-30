import { createServerFn } from '@tanstack/react-start'
import { DEMO_MODE_SERVER as DEMO_MODE } from '~/config'
import type { AppRole } from '~/lib/types'
import type { DeliveryShipmentAssignment } from '~/lib/delivery-shipment'
import {
  nextSimulatedShipmentStatus,
  simulatedStatusDescription,
  TEST_DELIVERY_CARRIER,
  type SimulationOutcome,
  type ShipmentStatus,
} from '~/lib/delivery-simulator'
import { getSupabaseAdminClient } from '~/utils/supabase-server'
import { requireUser } from './auth'
import { resolveDefaultStoreId } from './order-repository'
import { loadNoestCredentials } from './delivery-carriers'
import { matchNoestCreatedOrders } from './noest-results'
import {
  createNoestOrders,
  countNoestValidationFailures,
  getNoestLabel,
  getNoestTrackingInfo,
  getNoestWilayas,
  mapNoestTrackingStatus,
  orderedNoestActivities,
  NOEST_CARRIER_LABEL,
  NOEST_MAX_BATCH_SIZE,
  noestFailureMessage,
  requestNoestShipmentAction,
  validateNoestOrders,
  type NoestOrderInput,
  type NoestTrackingInfo,
} from './noest-client'

type ShipmentOrderInput = {
  sourceOrderId?: string
  sheetRow?: number
}

type DeliveryOrderRow = {
  id: string
  source_order_id: string
  customer_name: string
  phone: string
  wilaya: string
  baladiya: string
  address: string
  notes: string
  product: string
  color: string
  size: string
  price: number | string
  quantity: number
  delivery_type: string
}

type NoestPreparedOrder = {
  order: DeliveryOrderRow
  payload: NoestOrderInput
}

async function requireDeliveryOperator() {
  const userId = await requireUser()
  if (DEMO_MODE) return { userId, storeId: 'demo-store' }

  const supabase = getSupabaseAdminClient()
  const storeId = await resolveDefaultStoreId(userId, supabase)
  const { data, error } = await supabase
    .from('store_members')
    .select('role')
    .eq('store_id', storeId)
    .eq('user_id', userId)
    .eq('is_active', true)
  if (error) throw error

  const roles = (data || []).map((row) => row.role) as AppRole[]
  if (!roles.some((role) => role === 'admin' || role === 'shipping_manager')) {
    throw new Error('FORBIDDEN')
  }
  return { userId, storeId }
}

function makeBatchReference() {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '')
  const suffix = crypto.randomUUID().slice(0, 6).toUpperCase()
  return `TFB-${date}-${suffix}`
}

function makeTrackingNumber(sourceOrderId: string, carrier: string) {
  const prefix = carrier === TEST_DELIVERY_CARRIER ? 'TFT' : 'TF'
  return `${prefix}-${sourceOrderId}`.replace(/\s+/g, '-').slice(0, 120)
}

function chunksOf<T>(items: T[], size: number) {
  const result: T[][] = []
  for (let index = 0; index < items.length; index += size)
    result.push(items.slice(index, index + size))
  return result
}

function normalizeNoestLookup(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ولاية/gi, '')
    .replace(/[^a-z0-9\u0600-\u06ff]/gi, '')
    .toLowerCase()
}

function normalizeNoestPhone(value: string) {
  let digits = value.replace(/\D/g, '')
  if (digits.startsWith('213')) digits = `0${digits.slice(3)}`
  if (digits.length === 9 && !digits.startsWith('0')) digits = `0${digits}`
  if (digits.length < 9 || digits.length > 10)
    throw new Error(`رقم الهاتف غير صالح: ${value || 'فارغ'}`)
  return digits
}

function noestReference(sourceOrderId: string) {
  const clean = sourceOrderId
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
  return (clean.length >= 5 ? clean : `TF-${clean || crypto.randomUUID().slice(0, 8)}`).slice(
    0,
    100,
  )
}

function noestTypeId(value: string): 1 | 2 | 3 {
  const normalized = value.toLowerCase()
  if (normalized.includes('exchange') || normalized.includes('تبديل')) return 2
  if (normalized.includes('pickup') || normalized.includes('استلام')) return 3
  return 1
}

function isExplicitStopDesk(value: string) {
  const normalized = value.toLowerCase()
  return normalized.includes('stop') || normalized.includes('desk') || normalized.includes('مكتب')
}

function stationCodeFrom(value: string) {
  return value.match(/(?:station|code|desk|مكتب)\s*[:#-]?\s*([a-z0-9]{1,12})/i)?.[1]
}

function wilayaCodeFor(value: string, wilayas: Array<{ code: number | string; nom: string }>) {
  const numeric = value.match(/\b([1-9]|[1-5]\d)\b/)?.[1]
  if (numeric) return Number(numeric)
  const needle = normalizeNoestLookup(value)
  const match = wilayas.find((item) => {
    const name = normalizeNoestLookup(item.nom)
    return (
      name === needle || (needle.length > 3 && (name.includes(needle) || needle.includes(name)))
    )
  })
  const code = Number(match?.code)
  if (!Number.isInteger(code) || code < 1 || code > 58) {
    throw new Error(`تعذر مطابقة الولاية «${value || 'غير محددة'}» مع قائمة NOEST`)
  }
  return code
}

function prepareNoestOrder(
  order: DeliveryOrderRow,
  wilayas: Array<{ code: number | string; nom: string }>,
  shopName: string,
): NoestPreparedOrder {
  if (!order.customer_name.trim())
    throw new Error(`الطلب ${order.source_order_id}: اسم العميل مطلوب`)
  if (!order.product.trim()) throw new Error(`الطلب ${order.source_order_id}: اسم المنتج مطلوب`)
  if (!order.baladiya.trim()) throw new Error(`الطلب ${order.source_order_id}: البلدية مطلوبة`)
  const stopDesk = isExplicitStopDesk(order.delivery_type)
  const stationCode = stopDesk
    ? stationCodeFrom(`${order.delivery_type} ${order.notes}`)
    : undefined
  if (stopDesk && !stationCode) {
    throw new Error(
      `الطلب ${order.source_order_id}: أضف كود مكتب NOEST في نوع التوصيل، مثال: مكتب NOEST 16A`,
    )
  }
  const produit = [
    order.product,
    order.color && `لون ${order.color}`,
    order.size && `مقاس ${order.size}`,
    order.quantity > 1 && `×${order.quantity}`,
  ]
    .filter(Boolean)
    .join(' - ')
    .slice(0, 255)
  return {
    order,
    payload: {
      reference: noestReference(order.source_order_id),
      client: order.customer_name.trim().slice(0, 255),
      phone: normalizeNoestPhone(order.phone),
      adresse: (order.address.trim() || `${order.baladiya}، ${order.wilaya}`).slice(0, 255),
      wilaya_id: wilayaCodeFor(order.wilaya, wilayas),
      commune: order.baladiya.trim().slice(0, 120),
      montant: Number(order.price) || 0,
      remarque: order.notes.trim().slice(0, 255) || undefined,
      produit,
      type_id: noestTypeId(order.delivery_type),
      stop_desk: stopDesk ? 1 : 0,
      station_code: stationCode,
      shop_name: shopName.slice(0, 255),
    },
  }
}

export const getDeliveryShipments = createServerFn({ method: 'GET' }).handler(async () => {
  const { storeId } = await requireDeliveryOperator()
  if (DEMO_MODE) return [] as DeliveryShipmentAssignment[]

  const supabase = getSupabaseAdminClient()
  const { data, error } = await supabase
    .from('delivery_shipments')
    .select(
      'id,batch_id,order_id,tracking_number,status,created_at,delivery_batches!inner(reference,carrier),orders!inner(source_order_id,sheet_row)',
    )
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
  if (error) throw error

  return (data || []).map((row) => {
    const batch = row.delivery_batches as unknown as { reference: string; carrier: string }
    const order = row.orders as unknown as { source_order_id: string; sheet_row: number | null }
    return {
      id: row.id,
      batchId: row.batch_id,
      batchReference: batch.reference,
      carrier: batch.carrier,
      orderId: row.order_id,
      sourceOrderId: order.source_order_id,
      sheetRow: order.sheet_row,
      trackingNumber: row.tracking_number,
      status: row.status,
      createdAt: row.created_at,
    } as DeliveryShipmentAssignment
  })
})

export const createDeliveryBatch = createServerFn({ method: 'POST' })
  .validator((data: { carrier: string; notes?: string; orders: ShipmentOrderInput[] }) => data)
  .handler(async ({ data }) => {
    const carrier = data.carrier.trim().slice(0, 100)
    if (!carrier) throw new Error('شركة التوصيل مطلوبة')
    if (!data.orders.length) throw new Error('حدد طلباً واحداً على الأقل')
    if (data.orders.length > 500) throw new Error('الحد الأقصى للدفعة هو 500 طلب')

    const { userId, storeId } = await requireDeliveryOperator()
    const reference = makeBatchReference()
    if (DEMO_MODE) return { id: 'demo-batch', reference, count: data.orders.length }

    const supabase = getSupabaseAdminClient()
    const sourceIds = [
      ...new Set(data.orders.map((item) => item.sourceOrderId).filter(Boolean)),
    ] as string[]
    const sheetRows = [
      ...new Set(data.orders.map((item) => item.sheetRow).filter(Number.isInteger)),
    ] as number[]
    const found = new Map<string, DeliveryOrderRow>()

    const orderColumns =
      'id,source_order_id,customer_name,phone,wilaya,baladiya,address,notes,product,color,size,price,quantity,delivery_type'

    if (sourceIds.length) {
      const { data: rows, error } = await supabase
        .from('orders')
        .select(orderColumns)
        .eq('store_id', storeId)
        .is('deleted_at', null)
        .in('source_order_id', sourceIds)
      if (error) throw error
      for (const row of rows || []) found.set(row.id, row as DeliveryOrderRow)
    }
    if (sheetRows.length) {
      const { data: rows, error } = await supabase
        .from('orders')
        .select(orderColumns)
        .eq('store_id', storeId)
        .is('deleted_at', null)
        .in('sheet_row', sheetRows)
      if (error) throw error
      for (const row of rows || []) found.set(row.id, row as DeliveryOrderRow)
    }

    if (found.size !== data.orders.length) {
      throw new Error(`تم العثور على ${found.size} من أصل ${data.orders.length} طلب`)
    }

    let noestShipments: Array<{ order: DeliveryOrderRow; tracking: string }> | null = null
    const noestFailures: Array<{ reference: string; message: string }> = []
    let noestValidationFailures = 0

    if (carrier === NOEST_CARRIER_LABEL) {
      const orders = [...found.values()]
      const { data: assigned, error: assignedError } = await supabase
        .from('delivery_shipments')
        .select('order_id')
        .eq('store_id', storeId)
        .in(
          'order_id',
          orders.map((order) => order.id),
        )
      if (assignedError) throw assignedError
      if (assigned?.length) throw new Error(`${assigned.length} طلب محدد مرتبط بشحنة من قبل`)

      const credentials = await loadNoestCredentials(storeId, supabase)
      const wilayas = await getNoestWilayas(credentials)
      const prepared = orders.map((order) => prepareNoestOrder(order, wilayas, 'T-Flow'))
      noestShipments = []
      for (const chunk of chunksOf(prepared, NOEST_MAX_BATCH_SIZE)) {
        let response: Awaited<ReturnType<typeof createNoestOrders>>
        try {
          response = await createNoestOrders(
            credentials,
            chunk.map((item) => item.payload),
          )
        } catch (error) {
          // Keep earlier accepted chunks instead of dropping their remote tracking numbers.
          for (const item of chunk) {
            noestFailures.push({
              reference: item.payload.reference,
              message: error instanceof Error ? error.message : 'تعذر إنشاء الشحنة',
            })
          }
          continue
        }
        const passed = matchNoestCreatedOrders(
          chunk,
          (item) => item.payload.reference,
          response.passed,
        )
        noestShipments.push(
          ...passed.map(({ item, tracking }) => ({ order: item.order, tracking })),
        )
        const accountedFor = new Set(passed.map(({ item }) => item.payload.reference))
        for (const [index, failure] of Object.entries(response.failed || {})) {
          const item =
            chunk.find((entry) => entry.payload.reference === index) ||
            (/^(0|[1-9]\d*)$/.test(index) ? chunk[Number(index)] : undefined)
          if (item) accountedFor.add(item.payload.reference)
          noestFailures.push({
            reference: item?.payload.reference || index,
            message: noestFailureMessage(failure),
          })
        }
        for (const item of chunk) {
          if (!accountedFor.has(item.payload.reference)) {
            noestFailures.push({
              reference: item.payload.reference,
              message:
                'لم ترجع NOEST رقم تتبع يمكن مطابقته بهذه الطلبية؛ تحقق من حساب الشركة قبل إعادة الإرسال',
            })
          }
        }
      }
      if (!noestShipments.length) {
        const details = noestFailures
          .slice(0, 3)
          .map((item) => `${item.reference}: ${item.message}`)
          .join(' | ')
        throw new Error(`رفضت NOEST كل الطلبات${details ? ` — ${details}` : ''}`)
      }

      for (const chunk of chunksOf(noestShipments, NOEST_MAX_BATCH_SIZE)) {
        try {
          const validation = await validateNoestOrders(
            credentials,
            chunk.map((item) => item.tracking),
          )
          noestValidationFailures += countNoestValidationFailures(
            chunk.map((item) => item.tracking),
            validation,
          )
        } catch {
          // These shipments already exist remotely. Keep their tracking numbers
          // locally even when validation times out/rejects, so retries cannot
          // create a second shipment for the same order.
          noestValidationFailures += chunk.length
        }
      }
    }

    const { data: batch, error: batchError } = await supabase
      .from('delivery_batches')
      .insert({
        store_id: storeId,
        reference,
        carrier,
        notes: String(data.notes || '')
          .trim()
          .slice(0, 500),
        created_by: userId,
      })
      .select('id,reference')
      .single()
    if (batchError) throw batchError

    const ordersToSave =
      noestShipments ||
      [...found.values()].map((order) => ({
        order,
        tracking: makeTrackingNumber(order.source_order_id, carrier),
      }))
    const shipments = ordersToSave.map(({ order, tracking }) => ({
      store_id: storeId,
      batch_id: batch.id,
      order_id: order.id,
      tracking_number: tracking,
      status: 'ready',
    }))
    const { data: savedShipments, error: shipmentError } = await supabase
      .from('delivery_shipments')
      .upsert(shipments, {
        onConflict: 'store_id,order_id',
      })
      .select('id')
    if (shipmentError) {
      await supabase.from('delivery_batches').delete().eq('id', batch.id).eq('store_id', storeId)
      throw shipmentError
    }

    if (carrier === TEST_DELIVERY_CARRIER && savedShipments?.length) {
      const { error: eventError } = await supabase.from('delivery_shipment_events').insert(
        savedShipments.map((shipment) => ({
          store_id: storeId,
          shipment_id: shipment.id,
          status: 'ready',
          source: 'simulator',
          description: simulatedStatusDescription('ready'),
          metadata: { batchReference: reference },
          created_by: userId,
        })),
      )
      if (eventError) throw eventError
    }

    await supabase.from('audit_log').insert({
      store_id: storeId,
      actor_id: userId,
      action: 'create_delivery_batch',
      new_value: { batchId: batch.id, reference, carrier, count: shipments.length },
    })

    return {
      id: batch.id,
      reference: batch.reference,
      count: shipments.length,
      failedCount: noestFailures.length,
      validationFailedCount: noestValidationFailures,
      failures: noestFailures.slice(0, 10),
    }
  })

export const syncNoestShipments = createServerFn({ method: 'POST' })
  .validator((data: { shipmentIds?: string[] }) => data)
  .handler(async ({ data }) => {
    const { userId, storeId } = await requireDeliveryOperator()
    if (DEMO_MODE) return { checked: 0, updated: 0 }
    const supabase = getSupabaseAdminClient()
    let query = supabase
      .from('delivery_shipments')
      .select('id,tracking_number,status,delivery_batches!inner(carrier)')
      .eq('store_id', storeId)
      .eq('delivery_batches.carrier', NOEST_CARRIER_LABEL)
    const shipmentIds = [
      ...new Set((data.shipmentIds || []).map((id) => id.trim()).filter(Boolean)),
    ]
    if (shipmentIds.length) query = query.in('id', shipmentIds)
    const { data: rows, error } = await query
    if (error) throw error
    if (!rows?.length) throw new Error('لا توجد شحنات NOEST للمزامنة')

    const credentials = await loadNoestCredentials(storeId, supabase)
    const infoByTracking: Record<string, NoestTrackingInfo> = {}
    for (const chunk of chunksOf(
      rows.map((row) => row.tracking_number),
      NOEST_MAX_BATCH_SIZE,
    )) {
      Object.assign(infoByTracking, await getNoestTrackingInfo(credentials, chunk))
    }

    let updated = 0
    for (const row of rows) {
      const info = infoByTracking[row.tracking_number]
      if (!info) continue
      const status = mapNoestTrackingStatus(info)
      if (!status || status === row.status) continue
      const now = new Date().toISOString()
      const updates: Record<string, unknown> = { status }
      if (status === 'in_transit') updates.shipped_at = now
      if (status === 'delivered') updates.delivered_at = now
      const { error: updateError } = await supabase
        .from('delivery_shipments')
        .update(updates)
        .eq('id', row.id)
        .eq('store_id', storeId)
      if (updateError) throw updateError
      const activity = orderedNoestActivities(info)[0] || {}
      const eventKey = String(activity.event_key || activity.event || activity.key || status)
      const { error: eventError } = await supabase.from('delivery_shipment_events').insert({
        store_id: storeId,
        shipment_id: row.id,
        status,
        source: 'carrier',
        description: `NOEST: ${eventKey}`.slice(0, 255),
        metadata: { tracking: row.tracking_number, activity },
        created_by: userId,
      })
      if (eventError) throw eventError
      updated += 1
    }
    await supabase.from('audit_log').insert({
      store_id: storeId,
      actor_id: userId,
      action: 'sync_noest_shipments',
      new_value: { checked: rows.length, updated },
    })
    return { checked: rows.length, updated }
  })

export const downloadNoestShipmentLabel = createServerFn({ method: 'POST' })
  .validator((data: { shipmentId: string }) => data)
  .handler(async ({ data }) => {
    const { storeId } = await requireDeliveryOperator()
    if (DEMO_MODE) throw new Error('ملصق NOEST غير متاح في الوضع التجريبي')
    const supabase = getSupabaseAdminClient()
    const { data: shipment, error } = await supabase
      .from('delivery_shipments')
      .select('tracking_number,delivery_batches!inner(carrier)')
      .eq('id', data.shipmentId)
      .eq('store_id', storeId)
      .single()
    if (error) throw error
    const batch = shipment.delivery_batches as unknown as { carrier: string }
    if (batch.carrier !== NOEST_CARRIER_LABEL) throw new Error('هذه ليست شحنة NOEST')
    const credentials = await loadNoestCredentials(storeId, supabase)
    const pdf = await getNoestLabel(credentials, shipment.tracking_number)
    return {
      fileName: `NOEST-${shipment.tracking_number}.pdf`,
      base64: Buffer.from(pdf).toString('base64'),
    }
  })

export const askNoestShipmentAction = createServerFn({ method: 'POST' })
  .validator((data: { shipmentIds: string[]; action: 'new_attempt' | 'return' }) => data)
  .handler(async ({ data }) => {
    const ids = [...new Set(data.shipmentIds.map((id) => id.trim()).filter(Boolean))]
    if (!ids.length || ids.length > 50) throw new Error('حدد من 1 إلى 50 شحنة NOEST')
    const { userId, storeId } = await requireDeliveryOperator()
    if (DEMO_MODE) return { requested: ids.length }
    const supabase = getSupabaseAdminClient()
    const { data: rows, error } = await supabase
      .from('delivery_shipments')
      .select('id,tracking_number,delivery_batches!inner(carrier)')
      .eq('store_id', storeId)
      .in('id', ids)
      .eq('delivery_batches.carrier', NOEST_CARRIER_LABEL)
    if (error) throw error
    if (rows?.length !== ids.length) throw new Error('بعض الشحنات المحددة ليست تابعة لـ NOEST')
    const credentials = await loadNoestCredentials(storeId, supabase)
    for (const row of rows) {
      await requestNoestShipmentAction(credentials, row.tracking_number, data.action)
    }
    await supabase.from('audit_log').insert({
      store_id: storeId,
      actor_id: userId,
      action: `noest_${data.action}`,
      new_value: { shipmentIds: ids, count: ids.length },
    })
    return { requested: ids.length }
  })

export const simulateDeliveryShipments = createServerFn({ method: 'POST' })
  .validator((data: { shipmentIds: string[]; outcome: SimulationOutcome }) => data)
  .handler(async ({ data }) => {
    const shipmentIds = [...new Set(data.shipmentIds.map((id) => id.trim()).filter(Boolean))]
    if (!shipmentIds.length) throw new Error('حدد شحنة تجريبية واحدة على الأقل')
    if (shipmentIds.length > 100) throw new Error('الحد الأقصى للمحاكاة هو 100 شحنة')
    if (data.outcome !== 'advance' && data.outcome !== 'exception') {
      throw new Error('نتيجة المحاكاة غير صالحة')
    }

    const { userId, storeId } = await requireDeliveryOperator()
    if (DEMO_MODE) {
      return shipmentIds.map((shipmentId) => ({
        shipmentId,
        status: data.outcome === 'exception' ? 'exception' : 'in_transit',
      }))
    }

    const supabase = getSupabaseAdminClient()
    const { data: rows, error } = await supabase
      .from('delivery_shipments')
      .select('id,status,delivery_batches!inner(carrier)')
      .eq('store_id', storeId)
      .in('id', shipmentIds)
    if (error) throw error
    if ((rows || []).length !== shipmentIds.length) throw new Error('بعض الشحنات غير موجودة')

    const transitions = (rows || []).map((row) => {
      const batch = row.delivery_batches as unknown as { carrier: string }
      if (batch.carrier !== TEST_DELIVERY_CARRIER) {
        throw new Error('المحاكاة متاحة فقط لشحنات T-Flow Test')
      }
      return {
        shipmentId: row.id,
        status: nextSimulatedShipmentStatus(row.status as ShipmentStatus, data.outcome),
      }
    })

    for (const status of ['in_transit', 'delivered', 'exception'] as const) {
      const ids = transitions
        .filter((item) => item.status === status)
        .map((item) => item.shipmentId)
      if (!ids.length) continue
      const updates: Record<string, unknown> = { status }
      if (status === 'in_transit') updates.shipped_at = new Date().toISOString()
      if (status === 'delivered') updates.delivered_at = new Date().toISOString()
      const { error: updateError } = await supabase
        .from('delivery_shipments')
        .update(updates)
        .eq('store_id', storeId)
        .in('id', ids)
      if (updateError) throw updateError
    }

    const { error: eventsError } = await supabase.from('delivery_shipment_events').insert(
      transitions.map((transition) => ({
        store_id: storeId,
        shipment_id: transition.shipmentId,
        status: transition.status,
        source: 'simulator',
        description: simulatedStatusDescription(transition.status),
        metadata: { outcome: data.outcome },
        created_by: userId,
      })),
    )
    if (eventsError) throw eventsError

    await supabase.from('audit_log').insert({
      store_id: storeId,
      actor_id: userId,
      action: 'simulate_delivery_status',
      new_value: { outcome: data.outcome, count: transitions.length },
    })

    return transitions
  })

export const resolveDeliveryExceptions = createServerFn({ method: 'POST' })
  .validator((data: { shipmentIds: string[] }) => data)
  .handler(async ({ data }) => {
    const shipmentIds = [...new Set(data.shipmentIds.map((id) => id.trim()).filter(Boolean))]
    if (!shipmentIds.length) throw new Error('حدد شحنة استثنائية واحدة على الأقل')
    if (shipmentIds.length > 100) throw new Error('الحد الأقصى هو 100 شحنة')

    const { userId, storeId } = await requireDeliveryOperator()
    if (DEMO_MODE)
      return shipmentIds.map((shipmentId) => ({ shipmentId, status: 'ready' as const }))

    const supabase = getSupabaseAdminClient()
    const { data: rows, error } = await supabase
      .from('delivery_shipments')
      .select('id,status')
      .eq('store_id', storeId)
      .eq('status', 'exception')
      .in('id', shipmentIds)
    if (error) throw error
    if ((rows || []).length !== shipmentIds.length) {
      throw new Error('بعض الشحنات ليست في حالة استثناء أو لم تعد موجودة')
    }

    const resolvedAt = new Date().toISOString()
    const { error: updateError } = await supabase
      .from('delivery_shipments')
      .update({ status: 'ready', shipped_at: null, delivered_at: null })
      .eq('store_id', storeId)
      .in('id', shipmentIds)
    if (updateError) throw updateError

    const { error: eventsError } = await supabase.from('delivery_shipment_events').insert(
      shipmentIds.map((shipmentId) => ({
        store_id: storeId,
        shipment_id: shipmentId,
        status: 'ready',
        source: 'manual',
        description: 'تمت معالجة الاستثناء وإرجاع الشحنة إلى التجهيز',
        metadata: { resolvedAt },
        created_by: userId,
      })),
    )
    if (eventsError) throw eventsError

    await supabase.from('audit_log').insert({
      store_id: storeId,
      actor_id: userId,
      action: 'resolve_delivery_exception',
      new_value: { shipmentIds, count: shipmentIds.length },
    })

    return shipmentIds.map((shipmentId) => ({ shipmentId, status: 'ready' as const }))
  })
