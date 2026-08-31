import { createServerFn } from '@tanstack/react-start'
import { DEMO_MODE_SERVER as DEMO_MODE } from '~/config'
import { buildSystemHealth } from '~/lib/system-health'
import { getSupabaseAdminClient } from '~/utils/supabase-server'
import { requireAdmin } from './auth'
import { createStoreBackupSnapshot } from './maintenance'
import { resolveDefaultStoreId } from './order-repository'

interface StoreIntegrationHealthRow {
  provider: string
  is_active: boolean
  last_synced_at: string | null
  last_received_at: string | null
  error_count: number | string
  config: Record<string, unknown> | null
}

interface GoogleAccountHealthRow {
  id: string
  email: string
  is_active: boolean
  token_expires_at: string | null
}

interface SyncRunHealthRow {
  id: string
  provider: string
  status: string
  error_count: number | string
  error_summary: unknown
  started_at: string
  finished_at: string | null
}

interface WriteQueueHealthRow {
  id: string
  status: string
  attempts: number
  last_error: string | null
  created_at: string
}

function readSyncError(value: unknown) {
  if (Array.isArray(value)) return readSyncError(value[0])
  if (value && typeof value === 'object') {
    const entry = value as Record<string, unknown>
    return String(entry.message || entry.error || entry.code || '').trim()
  }
  return typeof value === 'string' ? value.trim() : ''
}

function explainSyncError(value: unknown) {
  const raw = readSyncError(value)
  const normalized = raw.toLowerCase()
  if (normalized.includes('google') && normalized.includes('ربط')) {
    return { message: raw, action: 'افتح Google Sheets وأعد ربط الحساب.' }
  }
  if (
    normalized.includes('invalid_grant') ||
    normalized.includes('bad request') ||
    normalized.includes('انتهت صلاحية')
  ) {
    return {
      message: 'انتهت صلاحية اتصال Google أو أُلغي من الحساب.',
      action: 'أعد ربط حساب Google، وانشر OAuth إلى Production لمنع انتهاء الربط بعد 7 أيام.',
    }
  }
  if (normalized.includes('not found') || normalized.includes('unable to parse range')) {
    return {
      message: raw || 'تعذر العثور على ملف Google Sheet أو الصفحة.',
      action: 'تحقق من اسم الصفحة وصلاحية الوصول إلى الملف.',
    }
  }
  return {
    message: raw || 'فشلت عملية مزامنة الطلبات.',
    action: 'افتح صفحة Google Sheets واضغط مزامنة لعرض الخطأ الحالي.',
  }
}

export const getSystemHealthOverview = createServerFn({ method: 'GET' }).handler(async () => {
  if (DEMO_MODE) {
    const generatedAt = new Date().toISOString()
    return {
      store: { id: 'demo-store', name: 'متجر تجريبي' },
      generatedAt,
      health: buildSystemHealth(
        {
          activeSheets: 1,
          lastSheetSyncAt: generatedAt,
          failedSyncRuns24h: 0,
          googleReconnectRequired: 0,
          pendingWritebacks: 0,
          failedWritebacks: 0,
          activeWebhooks: 1,
          rejectedWebhooks24h: 0,
          deliveryExceptions: 0,
          carrierStatus: 'not_configured',
        },
        new Date(generatedAt),
      ),
      incidents: [],
      lastBackupAt: null,
    }
  }

  const userId = await requireAdmin()
  const supabase = getSupabaseAdminClient()
  const storeId = await resolveDefaultStoreId(userId, supabase)
  const since24h = new Date(Date.now() - 24 * 3_600_000).toISOString()

  const [
    storeResult,
    integrationsResult,
    syncRunsResult,
    failedSyncCountResult,
    googleAccountsResult,
    rejectedWebhookResult,
    recentRejectedWebhooksResult,
    writeQueueResult,
    deliveryExceptionsResult,
    carrierResult,
    backupResult,
  ] = await Promise.all([
    supabase.from('stores').select('id,name').eq('id', storeId).single(),
    supabase
      .from('store_integrations')
      .select('provider,is_active,last_synced_at,last_received_at,error_count,config')
      .eq('store_id', storeId),
    supabase
      .from('order_sync_runs')
      .select('id,provider,status,error_count,error_summary,started_at,finished_at')
      .eq('store_id', storeId)
      .gte('started_at', since24h)
      .order('started_at', { ascending: false })
      .limit(10),
    supabase
      .from('order_sync_runs')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('status', 'failed')
      .gte('started_at', since24h),
    supabase
      .from('google_accounts')
      .select('id,email,is_active,token_expires_at')
      .eq('store_id', storeId),
    supabase
      .from('webhook_events')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('status', 'rejected')
      .gte('created_at', since24h),
    supabase
      .from('webhook_events')
      .select('id,error_message,created_at,external_order_id')
      .eq('store_id', storeId)
      .eq('status', 'rejected')
      .gte('created_at', since24h)
      .order('created_at', { ascending: false })
      .limit(10),
    supabase
      .from('integration_write_queue')
      .select('id,status,attempts,last_error,created_at')
      .eq('store_id', storeId)
      .in('status', ['pending', 'failed'])
      .order('created_at', { ascending: false })
      .limit(50),
    supabase
      .from('delivery_shipments')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', storeId)
      .eq('status', 'exception'),
    supabase
      .from('delivery_carrier_connections')
      .select('provider,connection_status,last_error,last_tested_at')
      .eq('store_id', storeId)
      .eq('is_active', true),
    supabase
      .from('audit_log')
      .select('created_at,new_value')
      .eq('store_id', storeId)
      .in('action', ['system_backup_snapshot', 'system_backup_export'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  const results = [
    storeResult,
    integrationsResult,
    syncRunsResult,
    failedSyncCountResult,
    googleAccountsResult,
    rejectedWebhookResult,
    recentRejectedWebhooksResult,
    writeQueueResult,
    deliveryExceptionsResult,
    carrierResult,
    backupResult,
  ]
  const failedResult = results.find((result) => result.error)
  if (failedResult?.error) throw failedResult.error
  if (!storeResult.data) throw new Error('تعذر العثور على المتجر.')

  const generatedAt = new Date().toISOString()
  const integrations = (integrationsResult.data || []) as StoreIntegrationHealthRow[]
  const activeSheets = integrations.filter(
    (integration) => integration.provider === 'google_sheets_oauth' && integration.is_active,
  )
  const activeWebhooks = integrations.filter(
    (integration) => integration.provider === 'webhook' && integration.is_active,
  )
  const syncRuns = (syncRunsResult.data || []) as SyncRunHealthRow[]
  const writeQueue = (writeQueueResult.data || []) as WriteQueueHealthRow[]
  const latestCompletedSyncIndex = syncRuns.findIndex((run) => run.status === 'completed')
  const unresolvedSyncRuns =
    latestCompletedSyncIndex === -1 ? syncRuns : syncRuns.slice(0, latestCompletedSyncIndex)
  const failedSyncRuns = unresolvedSyncRuns.filter((run) => run.status === 'failed')
  const failedSyncRuns24h =
    latestCompletedSyncIndex === -1 ? failedSyncCountResult.count || 0 : failedSyncRuns.length
  const googleAccounts = (googleAccountsResult.data || []) as GoogleAccountHealthRow[]
  const sheetAccountIds = new Set(
    integrations
      .filter((integration) => integration.provider === 'google_sheets_oauth')
      .map((integration) => String(integration.config?.googleAccountId || ''))
      .filter(Boolean),
  )
  const reconnectAccounts = googleAccounts.filter(
    (account) => sheetAccountIds.has(account.id) && !account.is_active,
  )
  const pendingWritebacks = writeQueue.filter((item) => item.status === 'pending')
  const failedWritebacks = writeQueue.filter((item) => item.status === 'failed')
  const carrierConnections = carrierResult.data || []
  const carrierError = carrierConnections.find(
    (connection) => connection.connection_status === 'error',
  )
  const carrierStatus = carrierError
    ? 'error'
    : carrierConnections.some((connection) => connection.connection_status === 'connected')
      ? 'connected'
      : carrierConnections.length
        ? 'untested'
        : 'not_configured'
  const lastSheetSyncAt =
    activeSheets
      .map((integration) => integration.last_synced_at)
      .filter((value): value is string => Boolean(value))
      .sort()
      .at(-1) || null

  const health = buildSystemHealth(
    {
      activeSheets: activeSheets.length,
      lastSheetSyncAt,
      failedSyncRuns24h,
      googleReconnectRequired: reconnectAccounts.length,
      pendingWritebacks: pendingWritebacks.length,
      failedWritebacks: failedWritebacks.length,
      activeWebhooks: activeWebhooks.length,
      rejectedWebhooks24h: rejectedWebhookResult.count || 0,
      deliveryExceptions: deliveryExceptionsResult.count || 0,
      carrierStatus,
    },
    new Date(generatedAt),
  )

  const incidents = [
    ...reconnectAccounts.map((account) => ({
      id: `google-account-${account.id}`,
      source: 'حساب Google',
      severity: 'critical' as const,
      message: 'انتهت صلاحية الربط وتوقفت المزامنة التلقائية.',
      details: `الحساب: ${account.email}`,
      action: 'أعد ربط الحساب من صفحة Google Sheets، ثم انشر OAuth إلى Production.',
      occurredAt: account.token_expires_at || generatedAt,
    })),
    ...failedSyncRuns.map((run) => {
      const diagnosis = explainSyncError(run.error_summary)
      return {
        id: `sync-${run.id}`,
        source: 'Google Sheets',
        severity: 'critical' as const,
        message: diagnosis.message,
        details: `المحاولة: ${run.finished_at || run.started_at}`,
        action: diagnosis.action,
        occurredAt: run.finished_at || run.started_at,
      }
    }),
    ...(recentRejectedWebhooksResult.data || []).map((event) => ({
      id: `webhook-${event.id}`,
      source: 'ربط المتجر',
      severity: 'warning' as const,
      message: event.error_message || 'تم رفض طلب وارد من المتجر.',
      details: event.external_order_id ? `الطلب الخارجي: ${event.external_order_id}` : '',
      action: 'راجع رابط المتجر والمفتاح السري ثم أعد إرسال الطلب.',
      occurredAt: event.created_at,
    })),
    ...failedWritebacks.map((item) => ({
      id: `writeback-${item.id}`,
      source: 'Google Sheets',
      severity: 'critical' as const,
      message: item.last_error || 'فشل تحديث الطلب في Google Sheets.',
      details: `${item.attempts} محاولات`,
      action: 'تحقق من صلاحية الكتابة وأعد ربط حساب Google عند الحاجة.',
      occurredAt: item.created_at,
    })),
    ...(carrierStatus === 'error'
      ? [
          {
            id: 'carrier-error',
            source: 'شركة التوصيل',
            severity: 'critical' as const,
            message: carrierError?.last_error || 'فشل اتصال شركة التوصيل.',
            details: carrierError?.provider ? `المزود: ${carrierError.provider}` : '',
            action: 'راجع بيانات شركة التوصيل ثم أعد اختبار الاتصال.',
            occurredAt: carrierError?.last_tested_at || generatedAt,
          },
        ]
      : []),
  ]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, 20)

  return {
    store: storeResult.data,
    generatedAt,
    health,
    incidents,
    lastBackupAt: backupResult.data?.created_at || null,
  }
})

export const recordBackupExport = createServerFn({ method: 'POST' })
  .validator((data: { orderCount: number; fileName: string; byteSize: number }) => data)
  .handler(async ({ data }) => {
    if (DEMO_MODE) return { createdAt: new Date().toISOString() }

    const userId = await requireAdmin()
    const supabase = getSupabaseAdminClient()
    const storeId = await resolveDefaultStoreId(userId, supabase)
    const backup = await createStoreBackupSnapshot({ storeId, actorId: userId, source: 'manual' })
    await supabase.from('audit_log').insert({
      actor_id: userId,
      store_id: storeId,
      action: 'system_backup_export',
      new_value: {
        snapshotId: backup.id,
        orderCount: Math.max(0, Math.floor(data.orderCount)),
        fileName: data.fileName.trim().slice(0, 120),
        byteSize: Math.max(0, Math.floor(data.byteSize)),
      },
    })
    return backup
  })
