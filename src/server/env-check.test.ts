import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('production environment validation', () => {
  it('does not cache a failed validation as successful', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_SUPABASE_URL', '')
    vi.resetModules()
    const { ensureEnvChecked } = await import('./env-check')
    expect(() => ensureEnvChecked()).toThrow('Missing required env var: APP_SUPABASE_URL')
    expect(() => ensureEnvChecked()).toThrow('Missing required env var: APP_SUPABASE_URL')
  })

  it('does not require the legacy Apps Script when Supabase is primary', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ORDER_STORAGE_MODE', 'supabase')
    vi.stubEnv('APP_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('APP_SUPABASE_SERVICE_ROLE_KEY', 'test-service-key')
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co')
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-public-key')
    vi.stubEnv('APPS_SCRIPT_URL', '')
    vi.resetModules()
    const { validateEnv } = await import('./env-check')
    expect(() => validateEnv()).not.toThrow()
    vi.stubEnv('ORDER_STORAGE_MODE', 'sheets')
    expect(() => validateEnv()).toThrow('Missing required env var: APPS_SCRIPT_URL')
  })
})
