'use client'

import type { LucideIcon } from 'lucide-react'
import { AlertCircle, Inbox, Loader2, RefreshCw, Search } from 'lucide-react'
import type { ReactNode } from 'react'

export type Tone = 'blue' | 'green' | 'amber' | 'red' | 'slate'

/**
 * Paleta de tonos reutilizable para tarjetas, métricas y badges.
 * Cada tono tiene una versión suave (fondos/etiquetas) y una versión en degradado
 * (íconos y barras) para mantener una identidad visual coherente en todo el panel.
 */
const toneClasses: Record<Tone, string> = {
  blue: 'bg-blue-50 text-[#1769AA] ring-blue-100',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  red: 'bg-rose-50 text-rose-700 ring-rose-100',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200',
}

const toneGradients: Record<Tone, string> = {
  blue: 'bg-gradient-to-br from-[#1769AA] to-sky-400 shadow-blue-500/25',
  green: 'bg-gradient-to-br from-emerald-500 to-teal-400 shadow-emerald-500/25',
  amber: 'bg-gradient-to-br from-amber-400 to-orange-500 shadow-amber-500/25',
  red: 'bg-gradient-to-br from-rose-500 to-red-500 shadow-rose-500/25',
  slate: 'bg-gradient-to-br from-slate-500 to-slate-400 shadow-slate-500/20',
}

const toneTopBars: Record<Tone, string> = {
  blue: 'from-[#1769AA] via-sky-400 to-cyan-300',
  green: 'from-emerald-500 via-teal-400 to-cyan-300',
  amber: 'from-amber-400 via-orange-400 to-yellow-300',
  red: 'from-rose-500 via-red-400 to-orange-300',
  slate: 'from-slate-400 via-slate-300 to-slate-200',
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
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold shadow-sm ring-1 ' +
        toneClasses[tone] +
        ' ' +
        className
      }
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </span>
  )
}

/**
 * Tarjeta de indicador (KPI) usada en los resúmenes de estudiante y docente.
 * Incluye una barra superior degradada, un ícono con relieve y un efecto de elevación
 * al pasar el cursor para dar sensación de tablero moderno sin perder legibilidad.
 */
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
    <article className="group relative overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_18px_45px_-32px_rgba(15,42,67,0.4)] transition duration-300 hover:-translate-y-1 hover:border-blue-200 hover:shadow-[0_24px_50px_-28px_rgba(23,105,170,0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0">
      <div
        aria-hidden="true"
        className={'absolute inset-x-0 top-0 h-1 bg-gradient-to-r ' + toneTopBars[tone]}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 size-24 rounded-full bg-slate-50 blur-2xl transition group-hover:bg-blue-50"
      />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
            {label}
          </p>
          <p className="mt-2 text-4xl font-black tracking-tight tabular-nums text-[#102A43]">
            {value}
          </p>
        </div>
        <span
          className={
            'grid size-12 shrink-0 place-items-center rounded-2xl text-white shadow-lg ring-1 ring-white/40 ' +
            toneGradients[tone]
          }
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
      <p className="relative mt-3 text-xs font-semibold leading-5 text-slate-500">{hint}</p>
    </article>
  )
}

/**
 * Contenedor base para las secciones del panel.
 * Unifica bordes redondeados, sombra suave y tipografía de títulos para que todas las
 * secciones (cursos, asistencia, reportes, etc.) se vean parte del mismo sistema.
 */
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
    <section
      className={
        'min-w-0 rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_18px_45px_-30px_rgba(15,42,67,0.35)] sm:p-6 ' +
        className
      }
    >
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0">
          <h2 className="text-base font-extrabold tracking-tight text-[#102A43] sm:text-lg">
            {title}
          </h2>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * Encabezado tipo portada para los dashboards de estudiante y docente.
 * El atributo `variant` cambia el degradado para diferenciar el rol:
 * azul para docentes y verde azulado para estudiantes.
 * Las acciones se reciben como `children` para reutilizar el componente en ambos paneles.
 */
export function DashboardHero({
  variant,
  eyebrow,
  title,
  description,
  icon: Icon,
  children,
}: {
  variant: 'teacher' | 'student'
  eyebrow: string
  title: string
  description: string
  icon?: LucideIcon
  children?: ReactNode
}) {
  const palette =
    variant === 'teacher'
      ? {
          shell: 'from-[#0b1f3a] via-[#143a6b] to-[#1769AA]',
          glowA: 'bg-sky-400/25',
          glowB: 'bg-indigo-300/20',
          accent: 'text-sky-300',
        }
      : {
          shell: 'from-[#06242c] via-[#0b3d45] to-[#0f766e]',
          glowA: 'bg-cyan-300/25',
          glowB: 'bg-emerald-300/20',
          accent: 'text-emerald-300',
        }

  return (
    <section
      className={
        'relative overflow-hidden rounded-3xl bg-gradient-to-br p-6 text-white shadow-[0_24px_60px_-28px_rgba(15,42,67,0.75)] sm:p-8 ' +
        palette.shell
      }
    >
      {/* Patrón de cuadrícula tenue: solo decorativo, no afecta la lectura ni la accesibilidad. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          maskImage: 'radial-gradient(ellipse at top right, black, transparent 72%)',
          WebkitMaskImage: 'radial-gradient(ellipse at top right, black, transparent 72%)',
        }}
      />
      {/* Halos de luz para dar profundidad al fondo sin usar imágenes externas. */}
      <div
        aria-hidden="true"
        className={
          'pointer-events-none absolute -right-16 -top-20 size-60 rounded-full blur-3xl ' +
          palette.glowA
        }
      />
      <div
        aria-hidden="true"
        className={
          'pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full blur-3xl ' +
          palette.glowB
        }
      />

      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-50 backdrop-blur">
            {Icon && <Icon className={'size-3.5 ' + palette.accent} aria-hidden="true" />}
            {eyebrow}
          </span>
          <h2 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/75">{description}</p>
        </div>
        {children && <div className="flex flex-wrap items-center gap-2.5">{children}</div>}
      </div>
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
    <div className="rounded-2xl border border-dashed border-slate-200 bg-gradient-to-b from-slate-50/90 to-white px-6 py-10 text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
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
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3.5 shadow-sm"
    >
      <p className="flex items-center gap-2.5 text-sm font-semibold text-rose-700">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-white text-rose-600 ring-1 ring-rose-100">
          <AlertCircle className="size-4" aria-hidden="true" />
        </span>
        {message}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          disabled={retrying}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-bold text-rose-700 shadow-sm transition hover:bg-rose-100 disabled:opacity-60"
        >
          <RefreshCw
            className={'size-3.5 ' + (retrying ? 'animate-spin' : '')}
            aria-hidden="true"
          />{' '}
          Reintentar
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
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#1769AA] focus:ring-4 focus:ring-blue-100/80"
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
        className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none transition focus:border-[#1769AA] focus:ring-4 focus:ring-blue-100/80"
      >
        {children}
      </select>
    </label>
  )
}

/**
 * Esqueleto de carga con la misma silueta del dashboard (portada + tarjetas).
 * Se usa mientras llega la primera respuesta del servidor para evitar saltos visuales.
 */
export function LoadingBlock({ label = 'Cargando información…' }: { label?: string }) {
  return (
    <div role="status" className="space-y-4">
      <div className="h-40 animate-pulse rounded-3xl bg-slate-200/70" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="h-32 animate-pulse rounded-3xl bg-slate-200/70" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-3xl bg-slate-200/70" />
      <p className="flex items-center justify-center gap-2 text-sm font-semibold text-slate-500">
        <Loader2 className="size-4 animate-spin text-[#1769AA]" aria-hidden="true" /> {label}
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
    <div className={'rounded-2xl px-3.5 py-2.5 shadow-sm ring-1 ' + toneClasses[tone]}>
      <p className="text-[10px] font-bold uppercase tracking-[0.12em] opacity-80">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</p>
    </div>
  )
}
