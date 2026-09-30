export function summarizeMaintenanceTask<
  T extends { results?: Array<{ ok: boolean }>; failed?: number },
>(result: PromiseSettledResult<T>, fallback: string) {
  if (result.status === 'rejected') {
    return {
      ok: false as const,
      error: result.reason instanceof Error ? result.reason.message : fallback,
    }
  }
  return {
    ...result.value,
    ok: !(result.value.failed || result.value.results?.some((item) => !item.ok)),
  }
}
