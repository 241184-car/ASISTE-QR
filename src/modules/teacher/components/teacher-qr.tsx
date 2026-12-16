'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  CheckCircle2,
  Clock3,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Signal,
  Users,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { getFirebaseClient } from '@/lib/firebase/client'
import { useAuth } from '@/modules/authentication/components/auth-provider'
import type { QrTokenResponse } from '@/modules/attendance/attendance-data'
import {
  AttendanceRequestError,
  requestQrToken,
  type QrTokenProvider,
} from '@/modules/attendance/services/attendance-client'
import { isAttendanceOrigin, isAttendanceStatus } from '@/shared/models/academic'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { qrWindowPhaseAt, effectiveQrCloseMs } from '@/shared/attendance/scan-window'
import type {
  TeacherAttendanceRow,
  TeacherPanelSnapshot,
  TeacherSessionDetail,
  TeacherSessionView,
} from '../teacher-data'
import { fetchTeacherSession } from '../services/teacher-client'
import { formatDateKey, formatTime } from '../format'
import { Badge, Card, EmptyState } from './ui'
import { useServerNow } from './use-server-now'

type LiveStatus = Exclude<TeacherAttendanceRow['status'], 'sin-registro'>

type LiveRecord = {
  studentId: string
  status: LiveStatus
  origin: TeacherAttendanceRow['origin']
  markedAt: string | null
}

function addMinutes(iso: string, minutes: number): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return formatTime(new Date(date.getTime() + minutes * 60_000).toISOString())
}

function countdown(seconds: number): string {
  const safe = Math.max(0, seconds)
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

function statusTone(status: LiveStatus): 'green' | 'amber' | 'red' | 'blue' {
  if (status === 'presente') return 'green'
  if (status === 'tardanza') return 'amber'
  if (status === 'ausente') return 'red'
  return 'blue'
}

export function QrSection({
  snapshot,
  token,
  initialSessionId,
  onShowSessions,
  onRefreshPanel,
}: {
  snapshot: TeacherPanelSnapshot
  token: QrTokenProvider
  initialSessionId?: string
  onShowSessions: () => void
  onRefreshPanel: () => void
}) {
  const sessions = snapshot.sessions
  const { user } = useAuth()
  const [sessionId, setSessionId] = useState(
    () =>
      (initialSessionId && sessions.some((session) => session.id === initialSessionId)
        ? initialSessionId
        : (sessions.find((session) => session.status === 'activa')?.id ?? sessions[0]?.id)) ?? '',
  )
  const session = sessions.find((item) => item.id === sessionId)
  const active = session?.status === 'activa'
  const settings = snapshot.settings ?? {
    presentMinutes: ATTENDANCE_DEFAULTS.presentMinutes,
    lateMinutes: ATTENDANCE_DEFAULTS.lateMinutes,
    qrWindowSeconds: ATTENDANCE_DEFAULTS.qrLifetimeSeconds,
    timezone: ATTENDANCE_DEFAULTS.timezone,
  }

  const [qr, setQr] = useState<QrTokenResponse | null>(null)
  const [qrError, setQrError] = useState('')
  const [qrErrorCode, setQrErrorCode] = useState('')
  const [qrLoading, setQrLoading] = useState(false)
  const deadlineRef = useRef<number | null>(null)
  const serverNow = useServerNow(qr?.serverTime ?? snapshot.now)

  const [rows, setRows] = useState<TeacherAttendanceRow[]>([])
  const [liveMode, setLiveMode] = useState<'connecting' | 'live' | 'polling'>('connecting')
  const detailRef = useRef<TeacherSessionDetail | null>(null)

  useEffect(() => {
    detailRef.current = null
    setRows([])
    setLiveMode('connecting')
  }, [session?.id])

  const sessionIdForQr = session?.id
  const loadToken = useCallback(async () => {
    if (!active || !sessionIdForQr) return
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
  }, [active, sessionIdForQr, token])

  const sessionPhase = session
    ? qrWindowPhaseAt({
        startsAt: session.startsAt,
        registrationClosesAt: session.registrationClosesAt,
        closesAt: session.closesAt,
        now: new Date(serverNow),
      })
    : 'closed'
  const closedByServerTime = Boolean(active && sessionPhase === 'closed')
  const closedByServer = qrErrorCode === 'window-closed' || qrErrorCode === 'session-closed'
  const showClosed = Boolean(active && (closedByServerTime || closedByServer))
  const effectiveCloseIso = session
    ? new Date(effectiveQrCloseMs(session.registrationClosesAt, session.closesAt)).toISOString()
    : null
  const showNotStarted = Boolean(
    active && !showClosed && (sessionPhase === 'not-started' || qrErrorCode === 'not-started'),
  )

  useEffect(() => {
    setQr(null)
    deadlineRef.current = null
    setQrError('')
    setQrErrorCode('')
  }, [session?.id])

  useEffect(() => {
    if (!active || !sessionIdForQr || sessionPhase !== 'open') return
    void loadToken()
  }, [active, loadToken, sessionIdForQr, sessionPhase])

  useEffect(() => {
    if (!qr || !active || sessionPhase !== 'open') return
    const windowMs = Math.max(1, qr.windowSeconds || settings.qrWindowSeconds) * 1000
    const delay = Math.max(1000, (deadlineRef.current ?? Date.now() + windowMs) - Date.now() + 250)
    const timer = window.setTimeout(() => void loadToken(), delay)
    return () => window.clearTimeout(timer)
  }, [active, loadToken, qr, sessionPhase, settings.qrWindowSeconds])

  useEffect(() => {
    if (!active) return
    const refresh = () => {
      if (document.visibilityState === 'visible' && sessionPhase === 'open') void loadToken()
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [active, loadToken, sessionPhase])

  const loadDetail = useCallback(async () => {
    if (!session) return
    try {
      const detail = await fetchTeacherSession(token, session.id)
      detailRef.current = detail
      setRows(detail.rows)
    } catch {
      // El listener o el siguiente sondeo reintentarán.
    }
  }, [session, token])

  useEffect(() => {
    if (!active || !session || !user) return
    const client = getFirebaseClient()
    if (!client) return

    void loadDetail()

    let unsubscribe: (() => void) | null = null
    const safety = window.setInterval(() => void loadDetail(), 15_000)

    const applyLive = (records: Map<string, LiveRecord>) => {
      const base =
        detailRef.current?.rows ??
        snapshot.students
          .filter((student) => student.courseIds.includes(session.courseId))
          .map<TeacherAttendanceRow>((student) => ({
            studentId: student.id,
            code: student.code,
            fullName: student.fullName,
            program: student.program,
            status: 'sin-registro',
            origin: null,
            markedAt: null,
          }))
      setRows(
        base.map((row) => {
          const record = records.get(row.studentId)
          return record
            ? {
                ...row,
                status: record.status,
                origin: record.origin,
                markedAt: record.markedAt,
              }
            : row
        }),
      )
    }

    try {
      const attendance = query(
        collection(client.firestore, 'attendance'),
        where('teacherUid', '==', user.uid),
        where('sessionId', '==', session.id),
        orderBy('markedAt', 'asc'),
      )
      unsubscribe = onSnapshot(
        attendance,
        (result) => {
          const records = new Map<string, LiveRecord>()
          for (const document of result.docs) {
            const data = document.data()
            const studentId = data.studentId
            if (typeof studentId !== 'string') continue
            if (!isAttendanceStatus(data.status) || !isAttendanceOrigin(data.origin)) continue
            const markedAt =
              data.markedAt && typeof data.markedAt.toDate === 'function'
                ? (data.markedAt.toDate() as Date).toISOString()
                : null
            records.set(studentId, {
              studentId,
              status: data.status,
              origin: data.origin,
              markedAt,
            })
          }
          applyLive(records)
          setLiveMode('live')
        },
        () => {
          setLiveMode('polling')
        },
      )
    } catch {
      setLiveMode('polling')
    }

    return () => {
      unsubscribe?.()
      window.clearInterval(safety)
    }
  }, [active, loadDetail, session, snapshot.students, user])

  const remaining =
    qr && deadlineRef.current ? Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000)) : 0
  const registered = rows.filter((row) => row.status !== 'sin-registro')
  const present = registered.filter((row) => row.status === 'presente').length
  const late = registered.filter((row) => row.status === 'tardanza').length
  const expected = session?.enrolled ?? rows.length
  const recent = [...registered]
    .sort((a, b) => (b.markedAt ?? '').localeCompare(a.markedAt ?? ''))
    .slice(0, 8)

  return (
    <div className="space-y-5">
      <Card
        title="Código QR de asistencia"
        description={`El servidor firma un token por franja de ${settings.qrWindowSeconds} segundos. El navegador solo lo proyecta.`}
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
            message="Abre una sesión de clase desde la sección Asistencia y podrás proyectar el código QR."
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
                        {effectiveCloseIso ? formatTime(effectiveCloseIso) : '—'}
                      </dd>
                    </div>
                  </dl>

                  <p className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm leading-6 text-slate-600">
                    Proyecta este código. El estudiante lo escanea con su sesión iniciada. El
                    servidor valida la firma, la sesión activa, la matrícula y la ventana de
                    puntualidad; los tokens vencidos se rechazan.
                  </p>
                </div>
              )}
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
                    La ventana de registro de esta clase ya cerró. Si la sesión sigue activa, puedes
                    cerrarla desde Asistencia.
                  </p>
                  <button
                    type="button"
                    onClick={onShowSessions}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"
                  >
                    Ir a Asistencia
                  </button>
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
                    El registro QR se abrirá a las {formatTime(session?.startsAt ?? '')}.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadToken()}
                    disabled={qrLoading}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#12558a] disabled:opacity-60"
                  >
                    <RefreshCw className="size-4" /> Reintentar
                  </button>
                </>
              ) : active && qr ? (
                <>
                  <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
                    <QRCodeSVG
                      value={qr.token}
                      size={232}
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
              ) : active && qrLoading ? (
                <>
                  <Loader2 className="size-8 animate-spin text-[#1769AA]" />
                  <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                    Generando token seguro…
                  </h3>
                </>
              ) : active && qrError ? (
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
                  <span className="grid size-16 place-items-center rounded-2xl bg-white text-slate-300 ring-1 ring-slate-200">
                    <QrCode className="size-8" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-base font-extrabold text-[#102A43]">
                    Sesión no disponible
                  </h3>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {session?.status === 'cerrada'
                      ? 'La sesión está cerrada. Abre una nueva sesión para proyectar el QR.'
                      : 'La ventana de registro está cerrada o la clase aún no inicia.'}
                  </p>
                </>
              )}
              <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Solo el docente propietario puede emitir este token
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card
        title="Asistencias en vivo"
        description="Los registros aparecen al escanear el QR. Si el listener falla, el panel sondea cada 15 s."
        action={
          <div className="flex items-center gap-2">
            <Badge tone={liveMode === 'live' ? 'green' : liveMode === 'polling' ? 'amber' : 'slate'}>
              {liveMode === 'live' ? 'Tiempo real' : liveMode === 'polling' ? 'Sondeo' : 'Conectando'}
            </Badge>
            <button
              type="button"
              onClick={() => {
                void loadDetail()
                onRefreshPanel()
              }}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
            >
              <RefreshCw className="size-4" /> Actualizar
            </button>
          </div>
        }
      >
        {!session ? (
          <EmptyState
            icon={Users}
            title="Sin sesión seleccionada"
            message="Selecciona una sesión para consultar sus asistencias."
          />
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                  Presentes
                </p>
                <p className="mt-1 text-2xl font-black text-emerald-900">{present}</p>
              </div>
              <div className="rounded-xl border border-amber-100 bg-amber-50 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700">
                  Tardanzas
                </p>
                <p className="mt-1 text-2xl font-black text-amber-900">{late}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  Registrados / matriculados
                </p>
                <p className="mt-1 text-2xl font-black text-[#102A43]">
                  {registered.length} / {expected}
                </p>
              </div>
            </div>

            {recent.length === 0 ? (
              <div className="mt-4">
                <EmptyState
                  icon={Signal}
                  title="Aún no hay registros"
                  message="Cuando un estudiante escanee el QR, su asistencia aparecerá aquí automáticamente."
                />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-100">
                {recent.map((row) => (
                  <li
                    key={row.studentId}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600">
                        <CheckCircle2 className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#102A43]">
                          {row.fullName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {row.code}
                          {row.origin ? ` · ${row.origin}` : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-xs font-bold text-slate-500">
                        {row.markedAt ? formatTime(row.markedAt) : '—'}
                      </span>
                      <Badge tone={statusTone(row.status as LiveStatus)}>
                        {row.status === 'sin-registro' ? 'Sin registro' : row.status}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-100 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
        <ShieldCheck className="size-5 shrink-0 text-[#1769AA]" />
        <p>
          Seguridad: el token se firma con HMAC-SHA256 por franjas de{' '}
          {settings.qrWindowSeconds} segundos y se valida en el servidor. Ningún estudiante escribe
          la asistencia directamente en Firestore.
        </p>
      </div>
    </div>
  )
}
