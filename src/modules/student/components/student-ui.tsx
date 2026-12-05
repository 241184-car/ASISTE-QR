'use client'

import type { ReactNode } from 'react'
import { initials } from '@/modules/teacher/format'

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
  const stroke = 14
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const filled = (safe / 100) * circumference
  const center = size / 2

  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        width={size}
        height={size}
        role="img"
        aria-label={`${label}: ${safe}%`}
        className="-rotate-90"
      >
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
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${filled} ${circumference - filled}`}
          className={
            safe >= 75 ? 'text-emerald-500' : safe >= 50 ? 'text-amber-400' : 'text-red-400'
          }
        />
      </svg>
      <div className="absolute text-center">
        <p className="text-4xl font-extrabold tabular-nums text-[#102A43]">{safe}%</p>
        <p className="mt-0.5 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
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
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className={'h-full rounded-full ' + tone} style={{ width: `${percent}%` }} />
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
        className={dimensions + ' shrink-0 rounded-2xl object-cover ring-2 ring-white'}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={
        dimensions +
        ' grid shrink-0 place-items-center rounded-2xl bg-[#1769AA] font-extrabold text-white'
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
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 py-2.5 last:border-0">
      <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="text-right text-sm font-semibold text-[#102A43]">{children}</dd>
    </div>
  )
}
