'use client'

import type { ReactNode } from 'react'
import { useId } from 'react'
import { initials } from '@/frontend/utils/format'

/**
 * Anillo de asistencia del estudiante.
 * El progreso se dibuja con SVG (sin librerías externas) usando un degradado único
 * por instancia y un color semántico: verde si va bien, ámbar si está en riesgo y rojo si es bajo.
 */
export function AttendanceDonut({
  value,
  size = 176,
  label = 'Asistencia',
}: {
  value: number
  size?: number
  label?: string
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)))
  const stroke = 16
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const filled = (safe / 100) * circumference
  const center = size / 2
  // useId puede incluir dos puntos; los limpiamos para que el id del degradado sea válido en SVG.
  const gradientId = 'attendance-gradient-' + useId().replace(/:/g, '')
  const palette =
    safe >= 75
      ? { from: '#34d399', to: '#0d9488', text: 'text-emerald-600' }
      : safe >= 50
        ? { from: '#fbbf24', to: '#f97316', text: 'text-amber-600' }
        : { from: '#fb7185', to: '#e11d48', text: 'text-rose-600' }

  return (
    <div
      className="relative grid shrink-0 place-items-center rounded-full bg-white/70 p-2 shadow-[0_20px_45px_-30px_rgba(13,148,136,0.6)] ring-1 ring-slate-100"
      style={{ width: size + 16, height: size + 16 }}
    >
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label={`${label}: ${safe}%`}
        className="-rotate-90"
      >
        <defs>
          <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.from} />
            <stop offset="100%" stopColor={palette.to} />
          </linearGradient>
        </defs>
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-slate-100"
        />
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference - filled}`}
          className="transition-[stroke-dasharray] duration-700 motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute text-center">
        <p className={'text-4xl font-black tabular-nums tracking-tight ' + palette.text}>{safe}%</p>
        <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          {label}
        </p>
      </div>
    </div>
  )
}

export function DistributionBar({
  label,
  value,
  total,
  tone,
}: {
  label: string
  value: number
  total: number
  tone: string
}) {
  const percent = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-bold text-slate-600">
        <span>{label}</span>
        <span className="tabular-nums">
          {value} <span className="font-semibold text-slate-400">({percent}%)</span>
        </span>
      </div>
      <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200/60">
        <div
          className={'h-full rounded-full transition-[width] duration-700 ' + tone}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  )
}

export function Avatar({
  name,
  photoUrl,
  size = 'md',
}: {
  name: string
  photoUrl?: string | null
  size?: 'sm' | 'md' | 'lg'
}) {
  const dimensions =
    size === 'lg' ? 'size-20 text-2xl' : size === 'sm' ? 'size-9 text-xs' : 'size-12 text-base'
  if (photoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={`Fotografía de ${name}`}
        className={dimensions + ' shrink-0 rounded-2xl object-cover ring-2 ring-white shadow-md'}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={
        dimensions +
        ' grid shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-600 font-extrabold text-white shadow-lg shadow-teal-900/25 ring-1 ring-white/30'
      }
    >
      {initials(name)}
    </span>
  )
}

export function isoDateKey(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Lima',
  }).format(date)
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-3 last:border-0">
      <dt className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</dt>
      <dd className="text-right text-sm font-semibold text-[#102A43]">{children}</dd>
    </div>
  )
}
