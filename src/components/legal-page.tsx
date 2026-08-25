import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'

export interface LegalSection {
  title: string
  content: ReactNode
}

export function LegalPage({
  eyebrow,
  title,
  updatedAt,
  introduction,
  sections,
}: {
  eyebrow: string
  title: string
  updatedAt: string
  introduction: string
  sections: LegalSection[]
}) {
  return (
    <div className="min-h-screen bg-[#080a0b] text-white">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#080a0b]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-black">
            <img src="/logo.png" alt="T-Flow" className="h-9 w-9 rounded-lg" />
            <span>
              <span className="text-red-500">T</span>-Flow
            </span>
          </Link>
          <Link
            to="/"
            className="rounded-xl border border-white/15 px-4 py-2 text-sm font-bold text-white/80 transition hover:border-red-500/60 hover:text-white"
          >
            العودة للرئيسية
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-14 sm:py-20">
        <div className="mb-12 border-b border-white/10 pb-10">
          <p className="mb-4 font-mono text-xs font-bold tracking-[0.2em] text-red-500">
            {eyebrow}
          </p>
          <h1 className="text-4xl font-black sm:text-5xl">{title}</h1>
          <p className="mt-4 max-w-3xl text-base leading-8 text-white/65">{introduction}</p>
          <p className="mt-5 text-xs text-white/40">آخر تحديث: {updatedAt}</p>
        </div>

        <div className="space-y-5">
          {sections.map((section, index) => (
            <section
              key={section.title}
              className="rounded-2xl border border-white/10 bg-white/[0.025] p-6 sm:p-8"
            >
              <div className="mb-4 flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-red-500">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <h2 className="text-xl font-extrabold">{section.title}</h2>
              </div>
              <div className="space-y-3 text-sm leading-7 text-white/65">{section.content}</div>
            </section>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3 text-sm">
          <Link to="/privacy" className="font-bold text-red-400 hover:text-red-300">
            سياسة الخصوصية
          </Link>
          <span className="text-white/20">•</span>
          <Link to="/terms" className="font-bold text-red-400 hover:text-red-300">
            شروط الاستخدام
          </Link>
          <span className="text-white/20">•</span>
          <a
            href="mailto:fahdbenayad2@gmail.com"
            className="font-bold text-red-400 hover:text-red-300"
          >
            تواصل معنا
          </a>
        </div>
      </main>
    </div>
  )
}
