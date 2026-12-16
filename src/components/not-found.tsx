import { Link } from '@tanstack/react-router'
import { ArrowLeft, Compass } from 'lucide-react'

export function NotFound() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-6 py-16 text-center">
      <div className="rounded-2xl bg-primary/10 p-5 mb-6">
        <Compass className="h-8 w-8 text-primary" aria-hidden="true" />
      </div>
      <p className="font-mono text-[13px] text-muted-foreground mb-2">404</p>
      <h1 className="text-2xl font-extrabold tracking-tight mb-2">هذه الصفحة غير موجودة</h1>
      <p className="text-sm text-muted-foreground max-w-sm leading-relaxed mb-7">
        ربما تغيّر الرابط أو حُذفت الصفحة. ارجع إلى لوحة التحكم وواصل عملك من هناك.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          لوحة التحكم
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link
          to="/"
          className="inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          الصفحة الرئيسية
        </Link>
      </div>
    </div>
  )
}
