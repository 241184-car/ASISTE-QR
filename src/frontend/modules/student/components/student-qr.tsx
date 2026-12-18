'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  Camera,
  Clock3,
  LockKeyhole,
  QrCode,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type {
  StudentPanelSnapshot,
  StudentQrAvailability,
  StudentQrSessionView,
} from '@/shared/contracts/student'
import { DAY_NAMES, dayOfWeek, formatDateKey, formatTime } from '@/frontend/utils/format'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { Badge, Card, EmptyState } from '@/frontend/modules/teacher/components/ui'
import { QrScanner } from './qr-scanner'

const AVAILABILITY: Record<
  string,
  { label: string; tone: 'green' | 'amber' | 'blue' | 'slate'; hint: string }
> = {
  presente: {
    label: 'Registro abierto',
    tone: 'green',
    hint: 'Estás dentro del tiempo de puntualidad.',
  },
  tardanza: {
    label: 'Tolerancia de tardanza',
    tone: 'amber',
    hint: 'El registro sigue abierto, pero se marcará como tardanza.',
  },
  proximo: {
    label: 'Aún no inicia',
    tone: 'blue',
    hint: 'La ventana se abrirá cuando empiece la clase.',
  },
  cerrado: {
    label: 'Registro cerrado',
    tone: 'slate',
    hint: 'La ventana de registro terminó.',
  },
}

function remainingLabel(seconds: number): string {
  if (seconds <= 0) return '00:00'
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

export function QrSection({
  snapshot,
  onRefresh,
}: {
  snapshot: StudentPanelSnapshot
  onRefresh: () => void
}) {
  const [now, setNow] = useState(() => Date.now())
  const [scanSession, setScanSession] = useState<StudentQrSessionView | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  const sessions = useMemo(
    () =>
      snapshot.activeSessions.map((session) => {
        const startsAt = new Date(session.startsAt).getTime()
        const presentUntil = new Date(session.presentUntil).getTime()
        const registrationCloses = new Date(session.registrationClosesAt).getTime()
        const blockCloses = new Date(session.closesAt).getTime()
        const closesAt = Number.isFinite(blockCloses)
          ? Math.min(registrationCloses, blockCloses)
          : registrationCloses
        let availability: StudentQrAvailability = 'cerrado'
        if (now < startsAt) availability = 'proximo'
        else if (now >= closesAt) availability = 'cerrado'
        else if (now < presentUntil) availability = 'presente'
        else availability = 'tardanza'
        return {
          ...session,
          availability,
          liveRemaining: Math.max(0, Math.floor((closesAt - now) / 1000)),
        }
      }),
    [now, snapshot.activeSessions],
  )
  const windowSeconds = snapshot.settings?.qrWindowSeconds ?? ATTENDANCE_DEFAULTS.qrLifetimeSeconds

  const todayKey = snapshot.todayKey
  const weekday = dayOfWeek(todayKey)
  const todaySchedules = snapshot.courses
    .flatMap((course) =>
      course.schedules
        .filter((schedule) => schedule.status === 'activo' && schedule.dayOfWeek === weekday)
        .map((schedule) => ({ ...schedule, courseCode: course.code, courseName: course.name })),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime))

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl bg-[#102A43] p-6 text-white shadow-xl sm:p-8">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="max-w-xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-blue-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] text-blue-300 ring-1 ring-blue-300/20">
              <Sparkles className="size-3.5" /> Registro QR en vivo
            </span>
            <h2 className="mt-3 text-2xl font-extrabold sm:text-3xl">Escáner QR de asistencia</h2>
            <p className="mt-2 text-sm leading-6 text-blue-100/70">
              Escanea el código proyectado por tu docente. El token rota cada {windowSeconds}{' '}
              segundos y se valida en el servidor junto con tu matrícula y la ventana de
              puntualidad.
            </p>
          </div>
          <div className="mx-auto grid size-40 shrink-0 place-items-center rounded-3xl border-2 border-dashed border-blue-300/30 bg-white/5">
            <div className="grid size-28 place-items-center rounded-2xl border border-blue-300/30">
              <QrCode className="size-12 text-blue-200/70" aria-hidden="true" />
            </div>
          </div>
        </div>
      </section>

      {sessions.length === 0 ? (
        <Card
          title="Sesiones de hoy"
          description={`${formatDateKey(todayKey)} · ${DAY_NAMES[weekday] ?? ''}`}
        >
          <EmptyState
            icon={Camera}
            title="No hay sesiones activas"
            message="Tu docente abre la sesión al iniciar la clase. Cuando exista una sesión activa, aparecerá aquí con su ventana de registro y el botón de escaneo."
          />
          {todaySchedules.length > 0 && (
            <div className="mt-5">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500">
                <CalendarDays className="size-3.5" /> Bloques programados para hoy
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {todaySchedules.map((schedule) => (
                  <li
                    key={schedule.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#102A43]">
                        {schedule.courseCode} · {schedule.courseName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {schedule.classroom || 'Aula por confirmar'}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold text-[#1769AA]">
                      {schedule.startTime} – {schedule.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {sessions.map((session) => {
            const state = AVAILABILITY[session.availability] ?? AVAILABILITY.cerrado
            return (
              <article
                key={session.id}
                className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1769AA]">
                      {session.courseCode}
                    </p>
                    <h3 className="mt-1 truncate text-lg font-extrabold text-[#102A43]">
                      {session.courseName}
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatDateKey(session.dateKey)} · {session.classroom || 'Aula por confirmar'}
                    </p>
                  </div>
                  <Badge tone={state.tone}>{state.label}</Badge>
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Inicio
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-[#102A43]">
                      {formatTime(session.startsAt)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 px-3 py-2">
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                      Cierre del bloque
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-[#102A43]">
                      {formatTime(session.closesAt)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-emerald-50 px-3 py-2">
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                      Puntual hasta
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-emerald-800">
                      {formatTime(session.presentUntil)}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-amber-50 px-3 py-2">
                    <dt className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                      Registro cierra
                    </dt>
                    <dd className="mt-0.5 font-mono text-sm font-bold text-amber-800">
                      {formatTime(session.registrationClosesAt)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <Clock3 className="size-3.5 text-[#1769AA]" />
                    {session.availability === 'cerrado'
                      ? 'Ventana finalizada'
                      : `Tiempo restante: ${remainingLabel(session.liveRemaining)}`}
                  </p>
                  <span className="text-[11px] font-semibold text-slate-500">{state.hint}</span>
                </div>

                <button
                  type="button"
                  disabled={
                    session.availability !== 'presente' && session.availability !== 'tardanza'
                  }
                  onClick={() => setScanSession(session)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1769AA] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#12558a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Camera className="size-4" /> Abrir escáner QR
                </button>
                <p className="mt-2 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  {session.availability === 'presente' || session.availability === 'tardanza'
                    ? `El código se renueva cada ${windowSeconds} segundos`
                    : 'Disponible durante la ventana de registro'}
                </p>
              </article>
            )
          })}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-slate-600">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
          <p>
            El token QR se firma por franjas de {windowSeconds} segundos y se valida en el servidor
            junto con tu matrícula, la sesión y la ventana de puntualidad.
          </p>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-3 text-xs leading-5 text-slate-600 shadow-sm">
          <LockKeyhole className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
          <p>
            No puedes registrar ni corregir asistencias manualmente. Cualquier intento de escritura
            directa en Firestore es rechazado por las reglas de seguridad.
          </p>
        </div>
      </div>

      {snapshot.settings && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500 shadow-sm">
          Configuración vigente: {snapshot.settings.presentMinutes} min de puntualidad,{' '}
          {snapshot.settings.lateMinutes} min de tolerancia, token QR de{' '}
          {snapshot.settings.qrWindowSeconds} s y zona horaria {snapshot.settings.timezone}.
        </p>
      )}

      {scanSession && (
        <QrScanner
          session={scanSession}
          onClose={() => setScanSession(null)}
          onRegistered={onRefresh}
        />
      )}
    </div>
  )
}
