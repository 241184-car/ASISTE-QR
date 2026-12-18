'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CalendarClock,
  Clock3,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { QrTokenResponse } from '@/shared/contracts/attendance'
import type {
  MonitorSessionView,
  MonitorSnapshot,
  MonitorTramo,
} from '@/shared/contracts/attendance'
import {
  AttendanceRequestError,
  requestQrToken,
  type QrTokenProvider,
} from '@/frontend/modules/attendance/services/attendance-client'
import { qrWindowPhaseAt, effectiveQrCloseMs } from '@/shared/attendance/scan-window'
import { useServerNow } from '@/frontend/hooks/use-server-now'

const POLL_MS = 20_000

const timeFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const dateTimeFormatter = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima',
  weekday: 'short',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return timeFormatter.format(date)
}

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return dateTimeFormatter.format(date)
}

function countdown(seconds: number): string {
  const safe = Math.max(0, seconds)
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

const tramoLabels: Record<MonitorTramo, string> = {
  programada: 'Programada',
  presente: 'Tramo: presente',
  tardanza: 'Tramo: tardanza',
  cerrado: 'Ventana cerrada',
}

const tramoClasses: Record<MonitorTramo, string> = {
  programada: 'bg-blue-50 text-[#1769AA] ring-blue-100',
  presente: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  tardanza: 'bg-amber-50 text-amber-700 ring-amber-100',
  cerrado: 'bg-slate-100 text-slate-600 ring-slate-200',
}

function liveTramo(session: MonitorSessionView, nowMs: number): MonitorTramo {
  const startsAt = new Date(session.startsAt).getTime()
  const presentUntil = new Date(session.presentUntil).getTime()
  const close = effectiveQrCloseMs(session.registrationClosesAt, session.endsAt)
  if (!Number.isFinite(nowMs)) return session.tramo
  if (nowMs < startsAt) return 'programada'
  if (nowMs < presentUntil) return 'presente'
  if (Number.isFinite(close) && nowMs < close) return 'tardanza'
  return 'cerrado'
}

function SessionMeta({ session }: { session: MonitorSessionView }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1769AA] ring-1 ring-blue-100">
        {session.courseCode}
      </span>
      <span className="font-semibold text-[#102A43]">{session.courseName}</span>
      <span className="text-slate-400">·</span>
      <span>Sección {session.section || '—'}</span>
      <span className="text-slate-400">·</span>
      <span>{session.period || '—'}</span>
    </div>
  )
}

function SessionSchedule({ session }: { session: MonitorSessionView }) {
  return (
    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Horario</dt>
        <dd className="mt-1 font-mono text-sm font-bold text-[#102A43]">
          {formatTime(session.startsAt)} – {formatTime(session.endsAt)}
        </dd>
      </div>
      <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
        <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Aula</dt>
        <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-[#102A43]">
          <MapPin className="size-3.5 text-slate-400" aria-hidden="true" />
          {session.classroom || '—'}
        </dd>
      </div>
      <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
        <dt className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
          Registro como presente hasta
        </dt>
        <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-emerald-800">
          <Clock3 className="size-3.5" aria-hidden="true" />
          {formatTime(session.presentUntil)}
        </dd>
      </div>
      <div className="rounded-xl border border-amber-100 bg-amber-50/60 p-3">
        <dt className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
          Cierre del registro
        </dt>
        <dd className="mt-1 flex items-center gap-1.5 font-mono text-sm font-bold text-amber-800">
          <Clock3 className="size-3.5" aria-hidden="true" />
          {formatTime(
            new Date(
              effectiveQrCloseMs(session.registrationClosesAt, session.endsAt),
            ).toISOString(),
          )}
        </dd>
      </div>
    </dl>
  )
}

export function QrMonitor({ token, kiosk = false }: { token: QrTokenProvider; kiosk?: boolean }) {
  const [snapshot, setSnapshot] = useState<MonitorSnapshot | null>(null)
  const [monitorError, setMonitorError] = useState('')
  const [monitorLoading, setMonitorLoading] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [qr, setQr] = useState<QrTokenResponse | null>(null)
  const [qrError, setQrError] = useState('')
  const [qrErrorCode, setQrErrorCode] = useState('')
  const [qrLoading, setQrLoading] = useState(false)
  const deadlineRef = useRef<number | null>(null)

  const loadMonitor = useCallback(async () => {
    setMonitorLoading(true)
    try {
      const authToken = await token()
      const response = await fetch('/api/attendance/qr/monitor', {
        cache: 'no-store',
        headers: { Authorization: 'Bearer ' + authToken },
      })
      const payload = (await response.json().catch(() => ({}))) as MonitorSnapshot & {
        message?: string
      }
      if (!response.ok) {
        throw new Error(payload.message || 'No se pudo consultar el monitor QR.')
      }
      setSnapshot(payload)
      setMonitorError('')
    } catch (reason) {
      setMonitorError(
        reason instanceof Error ? reason.message : 'No se pudo consultar el monitor QR.',
      )
    } finally {
      setMonitorLoading(false)
    }
  }, [token])

  useEffect(() => {
    void loadMonitor()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void loadMonitor()
    }, POLL_MS)
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadMonitor()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [loadMonitor])

  const active = snapshot?.active ?? []

  useEffect(() => {
    if (active.length === 0) {
      if (selectedId !== '') setSelectedId('')
      return
    }
    if (!active.some((item) => item.sessionId === selectedId)) {
      setSelectedId(active[0].sessionId)
    }
  }, [active, selectedId])

  const selected = active.find((item) => item.sessionId === selectedId) ?? null
  const settings = snapshot?.settings ?? null
  const serverNow = useServerNow(qr?.serverTime ?? snapshot?.now)

  const sessionIdForQr = selected?.sessionId
  const phase = selected
    ? qrWindowPhaseAt({
        startsAt: selected.startsAt,
        registrationClosesAt: selected.registrationClosesAt,
        closesAt: selected.endsAt,
        now: new Date(serverNow),
      })
    : 'closed'

  useEffect(() => {
    setQr(null)
    deadlineRef.current = null
    setQrError('')
    setQrErrorCode('')
  }, [selectedId])

  const loadToken = useCallback(async () => {
    if (!sessionIdForQr) return
    setQrLoading(true)
    try {
      const next = await requestQrToken(token, sessionIdForQr)
      const expiresAt = new Date(next.expiresAt).getTime()
      const serverTime = new Date(next.serverTime).getTime()
      deadlineRef.current = Date.now() + Math.max(0, expiresAt - serverTime)
      setQr(next)
      setQrError('')
      setQrErrorCode('')
    } catch (reason) {
      setQr(null)
      deadlineRef.current = null
      setQrErrorCode(reason instanceof AttendanceRequestError ? reason.code : '')
      setQrError(reason instanceof Error ? reason.message : 'No se pudo generar el código QR.')
    } finally {
      setQrLoading(false)
    }
  }, [sessionIdForQr, token])

  useEffect(() => {
    if (!sessionIdForQr || phase !== 'open') return
    void loadToken()
  }, [loadToken, phase, sessionIdForQr])

  const qrWindowSeconds = qr?.windowSeconds ?? settings?.qrWindowSeconds ?? 30

  useEffect(() => {
    if (!qr || phase !== 'open') return
    const windowMs = Math.max(1, qr.windowSeconds || qrWindowSeconds) * 1000
    const delay = Math.max(1000, (deadlineRef.current ?? Date.now() + windowMs) - Date.now() + 250)
    const timer = window.setTimeout(() => void loadToken(), delay)
    return () => window.clearTimeout(timer)
  }, [loadToken, phase, qr, qrWindowSeconds])

  const remaining = qr
    ? Math.max(0, Math.ceil((new Date(qr.expiresAt).getTime() - serverNow) / 1000))
    : 0

  const closedByServer = qrErrorCode === 'window-closed' || qrErrorCode === 'session-closed'
  const showClosed = Boolean(selected && (phase === 'closed' || closedByServer))
  const showNotStarted = Boolean(
    selected && !showClosed && (phase === 'not-started' || qrErrorCode === 'not-started'),
  )
  const tramo = selected ? liveTramo(selected, serverNow) : null
  const nextOccurrence = snapshot?.nextOccurrence ?? null

  return (
    <div className={kiosk ? 'mx-auto max-w-5xl space-y-6' : 'space-y-5'}>
      <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-[#102A43]">
              {kiosk ? 'Monitor QR de sala' : 'Monitor QR autónomo'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {kiosk ? 'Modo proyección · ' : ''}Sigue los horarios de{' '}
              {snapshot?.timezone ?? 'America/Lima'} y renueva el código solo mientras una clase
              está en su ventana de registro. Sondeo automático cada 20 s.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {snapshot && (
              <span className="rounded-full bg-slate-100 px-3 py-1 font-mono text-xs font-bold text-slate-600">
                Hora servidor: {formatTime(snapshot.now)}
              </span>
            )}
            <button
              type="button"
              onClick={() => void loadMonitor()}
              disabled={monitorLoading}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold text-[#1769AA] hover:bg-slate-50 disabled:opacity-60"
            >
              {monitorLoading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Actualizar
            </button>
          </div>
        </div>

        {snapshot && settings && (
          <p className="mt-3 text-xs font-semibold text-slate-500">
            Ventana QR configurada: {settings.qrWindowSeconds} s · presente{' '}
            {settings.presentMinutes} min · tardanza {settings.lateMinutes} min
          </p>
        )}

        {monitorError && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-100 bg-red-50 px-4 py-3"
          >
            <p className="text-sm font-semibold text-red-700">{monitorError}</p>
            <button
              type="button"
              onClick={() => void loadMonitor()}
              className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
            >
              Reintentar
            </button>
          </div>
        )}

        {!snapshot && monitorLoading && (
          <div className="mt-8 flex items-center justify-center gap-2 py-12 text-sm font-semibold text-slate-500">
            <Loader2 className="size-4 animate-spin text-[#1769AA]" /> Consultando sesiones activas…
          </div>
        )}
      </section>

      {snapshot && active.length === 0 && (
        <section className="space-y-4">
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-10 text-center shadow-sm sm:py-14">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-slate-50 text-slate-400 ring-1 ring-slate-200">
              <CalendarClock className="size-7" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold text-[#102A43]">
              Sin sesión activa en este horario
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
              No hay clases dentro de su ventana de registro en este momento. El monitor volverá a
              mostrar el QR automáticamente cuando empiece la próxima clase programada.
            </p>
          </div>

          {nextOccurrence && (
            <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-[#102A43]">Próxima clase</h3>
                <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1769AA] ring-1 ring-blue-100">
                  {formatDateTime(nextOccurrence.startsAt)}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                <SessionMeta session={nextOccurrence} />
                <SessionSchedule session={nextOccurrence} />
              </div>
            </div>
          )}

          {snapshot.closed.length > 0 && (
            <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <h3 className="text-base font-extrabold text-[#102A43]">Sesiones cerradas hoy</h3>
              <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
                {snapshot.closed.map((item) => (
                  <li
                    key={item.sessionId}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600">
                        {item.courseCode}
                      </span>
                      <span className="font-semibold text-[#102A43]">{item.courseName}</span>
                      <span className="text-slate-500">Sección {item.section || '—'}</span>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-500">
                      {formatTime(item.startsAt)} – {formatTime(item.endsAt)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {snapshot && active.length > 0 && (
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
          {active.length > 1 && (
            <div className="mb-4">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
                {active.length} sesiones activas · alternar
              </p>
              <div className="flex flex-wrap gap-2">
                {active.map((item) => (
                  <button
                    key={item.sessionId}
                    type="button"
                    aria-pressed={item.sessionId === selectedId}
                    onClick={() => setSelectedId(item.sessionId)}
                    className={
                      'rounded-xl px-3 py-2 text-sm font-bold ring-1 transition ' +
                      (item.sessionId === selectedId
                        ? 'bg-[#1769AA] text-white ring-[#1769AA]'
                        : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50')
                    }
                  >
                    {item.courseCode} · {formatTime(item.startsAt)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {selected ? (
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ring-1 ' +
                      tramoClasses[tramo ?? 'programada']
                    }
                  >
                    {tramoLabels[tramo ?? 'programada']}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    Sesión {selected.sessionId}
                  </span>
                </div>

                <SessionMeta session={selected} />
                <SessionSchedule session={selected} />

                <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm leading-6 text-slate-600">
                  Proyecta este código en el aula. El servidor valida la firma, la sesión activa y
                  la ventana de puntualidad; los tokens vencidos se rechazan.
                </p>
              </div>

              <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/70 p-6 text-center">
                {showClosed ? (
                  <>
                    <span className="grid size-16 place-items-center rounded-2xl bg-white text-slate-400 ring-1 ring-slate-200">
                      <QrCode className="size-8" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                      Registro cerrado
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      La ventana de registro de esta clase ya cerró. El monitor reanudará el QR en
                      la siguiente sesión activa.
                    </p>
                  </>
                ) : showNotStarted ? (
                  <>
                    <span className="grid size-16 place-items-center rounded-2xl bg-white text-[#1769AA] ring-1 ring-blue-100">
                      <Clock3 className="size-8" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                      La clase aún no inicia
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-slate-500">
                      El registro QR se abrirá a las {formatTime(selected.startsAt)}.
                    </p>
                  </>
                ) : qr ? (
                  <>
                    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                      <QRCodeSVG
                        value={qr.token}
                        size={kiosk ? 300 : 232}
                        level="M"
                        marginSize={2}
                        bgColor="#ffffff"
                        fgColor="#102A43"
                        title="Código QR de asistencia"
                      />
                    </div>
                    <p className="mt-3 font-mono text-2xl font-black tabular-nums text-[#102A43]">
                      {countdown(remaining)}
                    </p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-500">
                      Se renueva cada {qr.windowSeconds} s · vence {formatTime(qr.expiresAt)}
                    </p>
                    <div className="mt-3 flex w-full items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => void loadToken()}
                        disabled={qrLoading}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#12558a] disabled:opacity-60"
                      >
                        {qrLoading ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <RefreshCw className="size-4" />
                        )}
                        Renovar ahora
                      </button>
                    </div>
                    {remaining <= 0 && (
                      <p className="mt-2 text-xs font-bold text-amber-700">
                        Token vencido. Renovando…
                      </p>
                    )}
                  </>
                ) : qrLoading ? (
                  <>
                    <Loader2 className="size-8 animate-spin text-[#1769AA]" />
                    <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                      Generando token seguro…
                    </h3>
                  </>
                ) : qrError ? (
                  <>
                    <span className="grid size-16 place-items-center rounded-2xl bg-white text-amber-500 ring-1 ring-amber-200">
                      <QrCode className="size-8" aria-hidden="true" />
                    </span>
                    <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                      No se pudo generar el QR
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-slate-500">{qrError}</p>
                    <button
                      type="button"
                      onClick={() => void loadToken()}
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#12558a]"
                    >
                      <RefreshCw className="size-4" /> Reintentar
                    </button>
                  </>
                ) : (
                  <>
                    <Loader2 className="size-8 animate-spin text-[#1769AA]" />
                    <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                      Preparando el código QR…
                    </h3>
                  </>
                )}
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                  Emisión restringida a personal autorizado
                </p>
              </div>
            </div>
          ) : null}
        </section>
      )}

      {snapshot && active.length === 0 && snapshot.upcoming.length > 1 && (
        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
          <h3 className="text-base font-extrabold text-[#102A43]">Clases de hoy por venir</h3>
          <ul className="mt-3 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
            {snapshot.upcoming.map((item) => (
              <li
                key={item.sessionId}
                className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3 text-sm"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-bold text-[#1769AA]">
                    {item.courseCode}
                  </span>
                  <span className="font-semibold text-[#102A43]">{item.courseName}</span>
                  <span className="text-slate-500">Sección {item.section || '—'}</span>
                </div>
                <span className="font-mono text-xs font-bold text-slate-500">
                  {formatTime(item.startsAt)} – {formatTime(item.endsAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
        <ShieldCheck className="size-5 shrink-0 text-[#1769AA]" />
        <p>
          Seguridad: el token se firma con HMAC-SHA256 por franjas configurables y se valida en el
          servidor. Solo cuentas activas con rol autorizado pueden emitirlo.
        </p>
      </div>
    </div>
  )
}
