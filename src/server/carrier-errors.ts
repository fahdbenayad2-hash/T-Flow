/**
 * Adapted from CodFlow's delivery provider utilities (Apache-2.0).
 * Copyright 2026 Bilal Mansouri.
 * T-Flow modifications: tolerate null entries and bound the displayed error length.
 * See third-party/codflow/LICENSE and NOTICE.
 */
export function flattenCarrierErrors(errors: unknown): string | null {
  if (!errors || typeof errors !== 'object') return null
  const message = Array.isArray(errors)
    ? errors
        .map((entry: unknown) => {
          if (typeof entry === 'string') return entry
          if (!entry || typeof entry !== 'object') return ''
          const value = entry as { description?: unknown; message?: unknown }
          return typeof value.description === 'string'
            ? value.description
            : typeof value.message === 'string'
              ? value.message
              : JSON.stringify(entry)
        })
        .filter(Boolean)
        .join(' | ')
    : Object.entries(errors)
        .map(([field, value]) => {
          const messages = (Array.isArray(value) ? value : [value]).filter(
            (item) => typeof item === 'string' || typeof item === 'number',
          )
          return messages.length ? `${field}: ${messages.join(', ')}` : ''
        })
        .filter(Boolean)
        .join(' | ')
  return message ? message.slice(0, 500) : null
}
