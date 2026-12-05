'use client'

import { useState } from 'react'
import { ArrowLeft, Clock3, QrCode, ShieldCheck, Sparkles } from 'lucide-react'
import type { TeacherPanelSnapshot } from '../teacher-data'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { formatDateKey, formatTime } from '../format'
import { Badge, Card, EmptyState } from './ui'

function addMinutes(iso: string, minutes: number): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return formatTime(new Date(date.getTime() + minutes * 60_000).toISOString())
}

export function QrSection({
  snapshot,
  initialSessionId,
  onShowSessions,
}: {
  snapshot: TeacherPanelSnapshot
  initialSessionId?: string
  onShowSessions: () => void
}) {
  const sessions = snapshot.sessions
  const [sessionId, setSessionId] = useState(
    () =>
      (initialSessionId && sessions.some((session) => session.id === initialSessionId)
        ? initialSessionId
        : (sessions.find((session) => session.status === 'activa')?.id ?? sessions[0]?.id)) ?? '',
  )
  const session = sessions.find((item) => item.id === sessionId)
  const settings = snapshot.settings ?? {
    presentMinutes: ATTENDANCE_DEFAULTS.presentMinutes,
    lateMinutes: ATTENDANCE_DEFAULTS.lateMinutes,
    qrWindowSeconds: ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
    timezone: ATTENDANCE_DEFAULTS.timezone,
  }

  return (
    <div className="space-y-5">
      <Card
        title="Código QR de asistencia"
        description="Preparado para el token dinámico de la Fase 4, sin exponer mecanismos inseguros en el navegador."
        action={
          <button
            type="button"
            onClick={onShowSessions}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
          >
            <ArrowLeft className="size-4" /> Volver a asistencia
          </button>
        }
      >
        {sessions.length === 0 ? (
          <EmptyState
            icon={QrCode}
            title="Sin sesiones para mostrar"
            message="Abre una sesión de clase y podrás preparar la proyección del código QR cuando la Fase 4 esté habilitada."
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-bold text-slate-700">Sesión</span>
                <select
                  value={sessionId}
                  onChange={(event) => setSessionId(event.target.value)}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
                >
                  {sessions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatDateKey(item.dateKey)} · {item.courseCode} · {item.status}
                    </option>
                  ))}
                </select>
              </label>

              {session && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={session.status === 'cerrada' ? 'slate' : 'green'}>
                      {session.status === 'cerrada' ? 'Sesión cerrada' : 'Sesión activa'}
                    </Badge>
                    <Badge tone="blue">{session.courseCode}</Badge>
                    <span className="text-sm text-slate-500">{session.courseName}</span>
                  </div>

                  <dl className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Inicio de clase
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-bold text-[#102A43]">
                        {formatDateKey(session.dateKey)} · {formatTime(session.startsAt)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Fin del bloque
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-bold text-[#102A43]">
                        {formatTime(session.closesAt)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                        Registro como presente hasta
                      </dt>
                      <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-emerald-800">
                        <Clock3 className="size-3.5" />
                        {addMinutes(session.startsAt, settings.presentMinutes)}
                      </dd>
                    </div>
                    <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3">
                      <dt className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                        Cierre del registro
                      </dt>
                      <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-amber-800">
                        <Clock3 className="size-3.5" />
                        {addMinutes(
                          session.startsAt,
                          settings.presentMinutes + settings.lateMinutes,
                        )}
                      </dd>
                    </div>
                  </dl>

                  <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm leading-6 text-slate-600">
                    La ventana QR se renovará cada {settings.qrWindowSeconds} segundos. El docente
                    proyecta el código y el estudiante lo escanea con su sesión iniciada. La
                    validación del token, la ventana de puntualidad y el rechazo de duplicados se
                    ejecutan en el servidor.
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
              <span className="grid size-16 place-items-center rounded-2xl bg-white text-slate-300 ring-1 ring-slate-200">
                <QrCode className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-extrabold text-[#102A43]">Token QR dinámico</h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                La generación del código se habilitará en la Fase 4. No se emite ningún token desde
                el cliente.
              </p>
              <button
                type="button"
                disabled
                className="mt-4 inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white opacity-50"
              >
                <Sparkles className="size-4" /> Generar código QR
              </button>
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Disponible en Fase 4
              </p>
            </div>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
        <ShieldCheck className="size-5 shrink-0 text-[#1769AA]" />
        <p>
          Seguridad: el token QR se firmará con HMAC por franjas de 30 segundos y se validará en el
          servidor. Ningún estudiante escribe la asistencia directamente en Firestore.
        </p>
      </div>
    </div>
  )
}
