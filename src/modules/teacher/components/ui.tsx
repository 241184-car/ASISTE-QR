'use client'

import type { LucideIcon } from 'lucide-react'
import { AlertCircle, Inbox, Loader2, RefreshCw, Search } from 'lucide-react'
import type { ReactNode } from 'react'

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'slate'

const toneClasses: Record<Tone, string> = {
  blue: 'bg-blue-50 text-[#1769AA] ring-blue-100',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  red: 'bg-red-50 text-red-700 ring-red-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
}

export function Badge({
  children,
  tone = 'slate',
  className = '',
}: {
  children: ReactNode
  tone?: Tone
  className?: string
}) {
  return (
    <span
      className={
        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ring-1 ' +
        toneClasses[tone] +
        ' ' +
        className
      }
    >
      {children}
    </span>
  )
}

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = 'blue',
}: {
  label: string
  value: string | number
  hint: string
  icon: LucideIcon
  tone?: Tone
}) {
  return (
    <article className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-extrabold tabular-nums text-[#102A43]">{value}</p>
        </div>
        <span className={'grid size-11 place-items-center rounded-2xl ring-1 ' + toneClasses[tone]}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
      <p className="mt-3 text-xs font-semibold text-slate-500">{hint}</p>
    </article>
  )
}

export function Card({
  title,
  description,
  action,
  children,
  className = '',
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={'rounded-2xl border border-slate-100 bg-white p-5 shadow-sm ' + className}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-[#102A43]">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  message,
  children,
}: {
  icon?: LucideIcon
  title: string
  message: string
  children?: ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
      <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-white text-slate-400 ring-1 ring-slate-200">
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <h3 className="mt-4 text-base font-extrabold text-[#102A43]">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">{message}</p>
      {children && <div className="mt-5 flex justify-center">{children}</div>}
    </div>
  )
}

export function ErrorBanner({
  message,
  onRetry,
  retrying = false,
}: {
  message: string
  onRetry?: () => void
  retrying?: boolean
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-100 bg-red-50 px-4 py-3"
    >
      <p className="flex items-center gap-2 text-sm font-semibold text-red-700">
        <AlertCircle className="size-4 shrink-0" aria-hidden="true" /> {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
        >
          <RefreshCw className={'size-3.5 ' + (retrying ? 'animate-spin' : '')} /> Reintentar
        </button>
      )}
    </div>
  )
}

export function SearchField({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label: string
}) {
  return (
    <label className="relative block w-full sm:max-w-xs">
      <span className="sr-only">{label}</span>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-800 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
      />
    </label>
  )
}

export function FilterSelect({
  value,
  onChange,
  label,
  children,
}: {
  value: string
  onChange: (value: string) => void
  label: string
  children: ReactNode
}) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
      >
        {children}
      </select>
    </label>
  )
}

export function LoadingBlock({ label = 'Cargando información…' }: { label?: string }) {
  return (
    <div role="status" className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-32 animate-pulse rounded-2xl bg-slate-200/70" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />
      <p className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-500">
        <Loader2 className="size-4 animate-spin text-[#1769AA]" /> {label}
      </p>
    </div>
  )
}

export function Metric({
  label,
  value,
  tone = 'slate',
}: {
  label: string
  value: string | number
  tone?: Tone
}) {
  return (
    <div className={'rounded-xl px-3 py-2 ' + toneClasses[tone]}>
      <p className="text-[11px] font-bold uppercase tracking-[0.1em] opacity-80">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</p>
    </div>
  )
}
