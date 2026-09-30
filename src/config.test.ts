import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('production authentication mode', () => {
  it('never bypasses authentication when Supabase configuration is missing in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('APP_SUPABASE_URL', '')
    vi.resetModules()
    expect((await import('./config')).DEMO_MODE_SERVER).toBe(false)
  })

  it('allows the existing local demo only in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('APP_SUPABASE_URL', 'https://your-project-ref.supabase.co')
    vi.resetModules()
    expect((await import('./config')).DEMO_MODE_SERVER).toBe(true)
  })
})
