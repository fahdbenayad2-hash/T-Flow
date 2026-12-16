import { Link, useLocation, useNavigate } from '@tanstack/react-router'
import {
  LayoutDashboard,
  ShoppingCart,
  Users,
  Phone,
  Settings,
  Package,
  DollarSign,
  Truck,
  BarChart3,
  Shield,
  Webhook,
  LogOut,
  CreditCard,
  Activity,
  Rocket,
  Sun,
  Moon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTheme } from 'next-themes'
import { cn } from '~/lib/utils'
import { useRole, getRoleLabel } from '~/hooks/useRole'
import type { AppRole } from '~/lib/types'
import { Button } from '~/components/ui/button'
import { supabase } from '~/utils/supabase-client'
import { useQueryClient } from '@tanstack/react-query'
import { clearAuthCookie } from '~/utils/auth-cookie'

export interface NavItem {
  to: string
  label: string
  icon: typeof LayoutDashboard
  group: 'ops' | 'analytics' | 'system'
  roles?: AppRole[]
}

export const navItems: NavItem[] = [
  { to: '/onboarding', label: 'تجهيز المتجر', icon: Rocket, group: 'ops', roles: ['admin'] },
  { to: '/dashboard', label: 'لوحة التحكم', icon: LayoutDashboard, group: 'ops' },
  { to: '/orders', label: 'الطلبات', icon: ShoppingCart, group: 'ops' },
  { to: '/customers', label: 'العملاء', icon: Users, group: 'ops' },
  { to: '/call-center', label: 'مركز المكالمات', icon: Phone, group: 'ops' },
  { to: '/products', label: 'المنتجات', icon: Package, group: 'analytics', roles: ['admin'] },
  { to: '/earnings', label: 'الإيرادات', icon: DollarSign, group: 'analytics', roles: ['admin'] },
  {
    to: '/delivery',
    label: 'التوصيل',
    icon: Truck,
    group: 'analytics',
    roles: ['admin', 'shipping_manager'],
  },
  { to: '/reports', label: 'التقارير', icon: BarChart3, group: 'analytics', roles: ['admin'] },
  { to: '/integrations', label: 'ربط المتاجر', icon: Webhook, group: 'system', roles: ['admin'] },
  {
    to: '/billing',
    label: 'الباقات والاستعمال',
    icon: CreditCard,
    group: 'system',
    roles: ['admin'],
  },
  {
    to: '/system-health',
    label: 'صحة النظام',
    icon: Activity,
    group: 'system',
    roles: ['admin'],
  },
  { to: '/settings', label: 'الإعدادات', icon: Settings, group: 'system', roles: ['admin'] },
]

function NavGroup({
  label,
  items,
  pathname,
}: {
  label: string
  items: NavItem[]
  pathname: string
}) {
  if (items.length === 0) return null
  return (
    <div className="mb-4">
      <div
        className="px-3 pb-2 font-mono text-[9.5px] font-medium tracking-[0.16em] uppercase"
        style={{ color: 'rgba(242,242,243,0.32)' }}
      >
        {label}
      </div>
      <div className="space-y-0.5">
        {items.map((item) => {
          const isActive = pathname.startsWith(item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                'relative flex items-center gap-2.5 rounded-[10px] px-3 py-[9px] text-[13.5px] font-medium transition-all duration-150',
                isActive
                  ? 'bg-sidebar-accent text-white'
                  : 'text-white/60 hover:bg-white/5 hover:text-white',
              )}
            >
              <span
                className="h-[6px] w-[6px] shrink-0 rounded-full transition-all duration-200"
                style={{
                  background: isActive ? '#e31e24' : 'rgba(242,242,243,0.28)',
                  boxShadow: isActive ? '0 0 8px rgba(227,30,36,0.7)' : 'none',
                }}
              />
              <span className="flex-1">{item.label}</span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}

export function Sidebar() {
  const location = useLocation()
  const navigate = useNavigate()
  const { roles, isAdmin } = useRole()
  const queryClient = useQueryClient()
  const { resolvedTheme, setTheme } = useTheme()
  // Theme is browser-only; keep the server and first client render identical.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const isDark = !mounted || resolvedTheme !== 'light'

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut()
    } finally {
      clearAuthCookie()
      queryClient.clear()
      navigate({ to: '/' })
    }
  }

  const visibleNavItems = navItems.filter((item) => {
    if (!item.roles) return true
    return item.roles.some((r) => roles.includes(r))
  })

  const opsItems = visibleNavItems.filter((i) => i.group === 'ops')
  const analyticsItems = visibleNavItems.filter((i) => i.group === 'analytics')
  const systemItems = visibleNavItems.filter((i) => i.group === 'system' || i.to === '/users')

  const primaryRole = roles[0]
  const userInitials = 'م'
  const userName = primaryRole ? getRoleLabel(primaryRole) : 'مستخدم'

  return (
    <aside className="hidden md:flex md:w-[264px] md:flex-col md:fixed md:inset-y-0 md:overflow-hidden bg-sidebar-background text-sidebar-foreground border-l border-sidebar-border">
      {/* Brand header with diagonal stripes */}
      <div className="relative flex h-[66px] items-center gap-2.5 px-5 border-b border-white/[0.07] overflow-hidden">
        <div
          className="absolute inset-0 opacity-50 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-18deg, rgba(227,30,36,0.32) 0px, rgba(227,30,36,0.32) 2px, transparent 2px, transparent 30px)',
            WebkitMaskImage: 'linear-gradient(to left, black, transparent 72%)',
            maskImage: 'linear-gradient(to left, black, transparent 72%)',
          }}
        />
        <img
          src="/logo.png"
          alt="T-Flow"
          className="relative h-[30px] w-[30px] object-contain shrink-0"
        />
        <div className="relative leading-none">
          <div className="text-[19px] font-black tracking-tight">
            <span className="text-primary">T</span>-Flow
          </div>
          <div
            className="font-mono text-[8.5px] tracking-[0.18em] mt-[3px]"
            style={{ color: 'rgba(242,242,243,0.4)' }}
          >
            FAST · SMART · DELIVERED
          </div>
        </div>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <NavGroup label="العمليات" items={opsItems} pathname={location.pathname} />
        {analyticsItems.length > 0 && (
          <NavGroup label="التحليلات" items={analyticsItems} pathname={location.pathname} />
        )}
        {(systemItems.length > 0 || isAdmin) && (
          <NavGroup
            label="النظام"
            items={[
              ...systemItems,
              ...(isAdmin
                ? [
                    {
                      to: '/users',
                      label: 'إدارة المستخدمين',
                      icon: Shield,
                      group: 'system' as const,
                      roles: ['admin'] as AppRole[],
                    },
                  ]
                : []),
            ]}
            pathname={location.pathname}
          />
        )}
      </nav>

      {/* User section at bottom */}
      <div className="space-y-2 p-3 border-t border-white/[0.07]">
        <div className="flex items-center gap-2.5 rounded-[11px] bg-white/[0.04] p-2.5">
          <div
            className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px] text-[13px] font-bold text-white"
            style={{ background: 'linear-gradient(135deg, #e31e24, #7d1622)' }}
          >
            {userInitials}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-[13px] font-bold truncate">{userName}</div>
            <div
              className="flex items-center gap-1.5 text-[10px] mt-0.5"
              style={{ color: '#ff8286' }}
            >
              <span className="h-[5px] w-[5px] rounded-full bg-primary" />
              {primaryRole ? getRoleLabel(primaryRole) : 'مستخدم'}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            className="justify-center gap-2 text-white/60 hover:bg-white/5 hover:text-white"
            aria-label={isDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            {isDark ? 'فاتح' : 'داكن'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="justify-center gap-2 text-white/60 hover:bg-primary/10 hover:text-primary"
          >
            <LogOut className="h-4 w-4" />
            خروج
          </Button>
        </div>
      </div>
    </aside>
  )
}
