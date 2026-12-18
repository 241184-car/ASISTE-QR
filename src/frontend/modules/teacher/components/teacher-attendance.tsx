'use client'

import { useMemo, useState, type FormEvent } from 'react'
import {
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Eye,
  Loader2,
  QrCode,
  SearchX,
  StopCircle,
  X,
} from 'lucide-react'
import type {
  TeacherPanelSnapshot,
  TeacherSessionDetail,
  TeacherSessionView,
} from '@/shared/contracts/teacher'
import {
  fetchTeacherSession,
  runTeacherAction,
  type TokenProvider,
} from '../services/teacher-client'
import {
  ATTENDANCE_STATUS_LABELS,
  DAY_NAMES,
  SESSION_STATUS_LABELS,
  dayOfWeek,
  formatDateKey,
  formatTime,
} from '@/frontend/utils/format'
import { Badge, Card, EmptyState, ErrorBanner, FilterSelect, SearchField } from './ui'

type Notice = { tone: 'ok' | 'error'; message: string }

function scheduleIssue(
  schedule: { dayOfWeek: number; validFrom: string; validTo: string | null } | undefined,
  dateKey: string,
  todayKey: string,
): string {
  if (!schedule) return 'Selecciona un horario activo.'
  if (!dateKey) return 'Selecciona una fecha.'
  if (dateKey > todayKey) return 'No puedes crear sesiones en fechas futuras.'
  if (dateKey < schedule.validFrom) return 'La fecha es anterior a la vigencia del horario.'
  if (schedule.validTo && dateKey > schedule.validTo) {
    return 'La fecha es posterior a la vigencia del horario.'
  }
  const weekday = dayOfWeek(dateKey)
  if (weekday !== schedule.dayOfWeek) {
    return `La fecha debe ser ${DAY_NAMES[schedule.dayOfWeek]?.toLowerCase() ?? 'el día del horario'}.`
  }
  return ''
}

function SessionStatusBadge({ status }: { status: string }) {
  const tone = status === 'cerrada' ? 'slate' : status === 'activa' ? 'green' : 'amber'
  return <Badge tone={tone}>{SESSION_STATUS_LABELS[status] ?? status}</Badge>
}

function AttendanceBadge({ status }: { status: string }) {
  const tone =
    status === 'presente'
      ? 'green'
      : status === 'tardanza'
        ? 'amber'
        : status === 'justificado'
          ? 'blue'
          : status === 'ausente'
            ? 'red'
            : 'slate'
  return <Badge tone={tone}>{ATTENDANCE_STATUS_LABELS[status] ?? status}</Badge>
}

export function SessionsSection({
  snapshot,
  token,
  onRefresh,
  onShowQr,
}: {
  snapshot: TeacherPanelSnapshot
  token: TokenProvider
  onRefresh: () => Promise<void>
  onShowQr: (sessionId: string) => void
}) {
  const activeSchedules = snapshot.schedules.filter((schedule) => schedule.status === 'activo')
  const [scheduleId, setScheduleId] = useState(
    () => activeSchedules[0]?.id ?? snapshot.schedules[0]?.id ?? '',
  )
  const [dateKey, setDateKey] = useState(snapshot.todayKey)
  const [query, setQuery] = useState('')
  const [courseId, setCourseId] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [dateFilter, setDateFilter] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [detail, setDetail] = useState<TeacherSessionDetail | null>(null)
  const [detailPending, setDetailPending] = useState(false)
  const [detailError, setDetailError] = useState('')

  const schedule = snapshot.schedules.find((item) => item.id === scheduleId)
  const issue = scheduleIssue(schedule, dateKey, snapshot.todayKey)
  const canOpen = Boolean(schedule) && !issue && pending === null

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return snapshot.sessions.filter((session) => {
      if (courseId && session.courseId !== courseId) return false
      if (statusFilter && session.status !== statusFilter) return false
      if (dateFilter && session.dateKey !== dateFilter) return false
      if (!term) return true
      return [session.courseCode, session.courseName, session.dateKey, session.status]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [courseId, dateFilter, query, snapshot.sessions, statusFilter])

  async function openSession(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canOpen) return
    setPending('open')
    setNotice(null)
    try {
      const result = await runTeacherAction(token, {
        action: 'open-session',
        scheduleId,
        dateKey,
      })
      setNotice({ tone: 'ok', message: result.message })
      await onRefresh()
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'No se pudo abrir la sesión.',
      })
    } finally {
      setPending(null)
    }
  }

  async function closeCurrentSession(session: TeacherSessionView) {
    if (
      !window.confirm(
        `¿Cerrar la sesión de ${session.courseName} del ${formatDateKey(session.dateKey)}?`,
      )
    ) {
      return
    }
    setPending(session.id)
    setNotice(null)
    try {
      const result = await runTeacherAction(token, {
        action: 'close-session',
        sessionId: session.id,
      })
      setNotice({ tone: 'ok', message: result.message })
      if (detail?.session.id === session.id) setDetail(null)
      await onRefresh()
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'No se pudo cerrar la sesión.',
      })
    } finally {
      setPending(null)
    }
  }

  async function loadDetail(sessionId: string) {
    setDetailPending(true)
    setDetailError('')
    setDetail(null)
    try {
      setDetail(await fetchTeacherSession(token, sessionId))
    } catch (error) {
      setDetailError(
        error instanceof Error ? error.message : 'No se pudo consultar el detalle de la sesión.',
      )
    } finally {
      setDetailPending(false)
    }
  }

  return (
    <div className="space-y-5">
      {notice && (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={
            'rounded-xl px-4 py-3 text-sm font-semibold ' +
            (notice.tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700')
          }
        >
          {notice.message}
        </p>
      )}

      <Card
        title="Historial de sesiones"
        description={`${filtered.length} de ${snapshot.sessions.length} sesiones · las sesiones automáticas se preparan y cierran según el horario`}
        action={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <SearchField
              value={query}
              onChange={setQuery}
              label="Buscar sesiones"
              placeholder="Curso o fecha"
            />
            <FilterSelect value={courseId} onChange={setCourseId} label="Filtrar por curso">
              <option value="">Todos los cursos</option>
              {snapshot.courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              value={statusFilter}
              onChange={setStatusFilter}
              label="Filtrar por estado"
            >
              <option value="">Todos los estados</option>
              <option value="activa">Activas</option>
              <option value="cerrada">Cerradas</option>
              <option value="programada">Programadas</option>
            </FilterSelect>
            <label className="block">
              <span className="sr-only">Filtrar por fecha</span>
              <input
                type="date"
                value={dateFilter}
                onChange={(event) => setDateFilter(event.target.value)}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>
        }
      >
        {snapshot.sessions.length === 0 ? (
          <EmptyState
            icon={Clock3}
            title="Aún no hay sesiones"
            message="Cuando el horario prepare una sesión o abras una desde el respaldo manual, aparecerá aquí para consultar su detalle."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Sin sesiones para los filtros"
            message="Cambia el curso, el estado o la fecha para ampliar la búsqueda."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2.5 font-bold">Fecha</th>
                  <th className="px-2 py-2.5 font-bold">Curso</th>
                  <th className="px-2 py-2.5 font-bold">Horario</th>
                  <th className="px-2 py-2.5 font-bold">Estado</th>
                  <th className="px-2 py-2.5 text-center font-bold">Presentes</th>
                  <th className="px-2 py-2.5 text-center font-bold">Tardanzas</th>
                  <th className="px-2 py-2.5 text-center font-bold">Ausentes</th>
                  <th className="px-2 py-2.5 text-center font-bold">Justificados</th>
                  <th className="px-2 py-2.5 text-right font-bold">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((session) => (
                  <tr key={session.id} className="hover:bg-slate-50/70">
                    <td className="px-2 py-3 font-semibold text-[#102A43]">
                      {formatDateKey(session.dateKey)}
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-bold text-[#102A43]">{session.courseCode}</p>
                      <p className="text-xs text-slate-500">{session.courseName}</p>
                    </td>
                    <td className="px-2 py-3 font-mono text-xs text-slate-600">
                      {formatTime(session.startsAt)} – {formatTime(session.closesAt)}
                    </td>
                    <td className="px-2 py-3">
                      <SessionStatusBadge status={session.status} />
                    </td>
                    <td className="px-2 py-3 text-center font-bold tabular-nums text-emerald-700">
                      {session.present}
                    </td>
                    <td className="px-2 py-3 text-center font-bold tabular-nums text-amber-700">
                      {session.late}
                    </td>
                    <td className="px-2 py-3 text-center">
                      <span className="font-bold tabular-nums text-red-700">
                        {session.absent + session.pending}
                      </span>
                      {session.pending > 0 && (
                        <span className="block text-[11px] text-slate-500">
                          {session.pending} sin registro
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-3 text-center font-bold tabular-nums text-sky-700">
                      {session.justified}
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => void loadDetail(session.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                          <Eye className="size-3.5" /> Detalle
                        </button>
                        {session.status !== 'cerrada' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onShowQr(session.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1.5 text-xs font-bold text-[#1769AA] hover:bg-blue-50"
                            >
                              <QrCode className="size-3.5" /> QR
                            </button>
                            <button
                              type="button"
                              disabled={pending !== null}
                              onClick={() => void closeCurrentSession(session)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#102A43] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#0b1f33] disabled:opacity-50"
                            >
                              {pending === session.id ? (
                                <Loader2 className="size-3.5 animate-spin" />
                              ) : (
                                <StopCircle className="size-3.5" />
                              )}
                              Cerrar
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Respaldo manual"
        description="Abre una sesión de forma manual solo si el flujo automático por horario no está disponible."
      >
        <details className="group rounded-xl border border-slate-200 bg-slate-50/60">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-[#102A43]">
            Abrir sesión manualmente
            <span className="text-xs font-semibold text-slate-500 group-open:hidden">
              Mostrar formulario
            </span>
          </summary>
          <div className="border-t border-slate-200 p-4">
            <p className="mb-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-800">
              Las sesiones abiertas manualmente quedan con{' '}
              <code className="font-mono text-xs">automaticallyPrepared: false</code> y no se
              cierran solas: debes cerrarlas tú. El sistema prepara y cierra automáticamente las
              sesiones según el horario vigente.
            </p>
            {activeSchedules.length === 0 ? (
              <EmptyState
                icon={CalendarPlus}
                title="Sin horarios activos"
                message="Necesitas al menos un horario activo para crear una sesión. El administrador registra los horarios de tus cursos."
              />
            ) : (
              <form
                onSubmit={openSession}
                method="post"
                className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
              >
                <label className="block xl:col-span-2">
                  <span className="mb-1.5 block text-sm font-bold text-slate-700">Horario</span>
                  <select
                    value={scheduleId}
                    onChange={(event) => setScheduleId(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
                  >
                    {activeSchedules.map((item) => (
                      <option key={item.id} value={item.id}>
                        {DAY_NAMES[item.dayOfWeek]} {item.startTime}–{item.endTime} ·{' '}
                        {item.courseCode} · {item.courseName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="mb-1.5 block text-sm font-bold text-slate-700">
                    Fecha de clase
                  </span>
                  <input
                    type="date"
                    value={dateKey}
                    max={snapshot.todayKey}
                    onChange={(event) => setDateKey(event.target.value)}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
                  />
                </label>
                <div className="sm:col-span-2 xl:col-span-3">
                  <p
                    className={
                      'rounded-xl px-4 py-3 text-sm font-semibold ' +
                      (issue ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700')
                    }
                  >
                    {issue ||
                      `Se abrirá el bloque de ${formatDateKey(dateKey)} (${DAY_NAMES[dayOfWeek(dateKey)]}) y quedará disponible para el registro QR.`}
                  </p>
                </div>
                <div className="sm:col-span-2 xl:col-span-3">
                  <button
                    type="submit"
                    disabled={!canOpen}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#1769AA] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#125b95] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {pending === 'open' ? (
                      <>
                        <Loader2 className="size-4 animate-spin" /> Abriendo…
                      </>
                    ) : (
                      <>
                        <CalendarPlus className="size-4" /> Abrir sesión manual
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </details>
      </Card>

      {detailError && <ErrorBanner message={detailError} onRetry={() => setDetailError('')} />}

      {detailPending && (
        <p
          role="status"
          className="flex items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-white px-4 py-6 text-sm font-semibold text-slate-500"
        >
          <Loader2 className="size-4 animate-spin text-[#1769AA]" /> Cargando detalle de la sesión…
        </p>
      )}

      {detail && (
        <Card
          title={`Detalle · ${detail.session.courseCode}`}
          description={`${formatDateKey(detail.session.dateKey)} · ${formatTime(detail.session.startsAt)} – ${formatTime(detail.session.closesAt)}`}
          action={
            <button
              type="button"
              onClick={() => setDetail(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              <X className="size-3.5" /> Cerrar detalle
            </button>
          }
        >
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-700">
              <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">Presentes</p>
              <p className="text-xl font-extrabold tabular-nums">{detail.session.present}</p>
            </div>
            <div className="rounded-xl bg-amber-50 px-3 py-2 text-amber-700">
              <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">Tardanzas</p>
              <p className="text-xl font-extrabold tabular-nums">{detail.session.late}</p>
            </div>
            <div className="rounded-xl bg-red-50 px-3 py-2 text-red-700">
              <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">Ausentes</p>
              <p className="text-xl font-extrabold tabular-nums">
                {detail.session.absent + detail.session.pending}
              </p>
            </div>
            <div className="rounded-xl bg-sky-50 px-3 py-2 text-sky-700">
              <p className="text-[11px] font-bold uppercase tracking-wide opacity-80">
                Justificados
              </p>
              <p className="text-xl font-extrabold tabular-nums">{detail.session.justified}</p>
            </div>
          </div>
          {detail.rows.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="Sin estudiantes matriculados"
              message="El curso no tiene matrículas activas para mostrar."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-2 py-2.5 font-bold">Estudiante</th>
                    <th className="px-2 py-2.5 font-bold">Código</th>
                    <th className="px-2 py-2.5 font-bold">Estado</th>
                    <th className="px-2 py-2.5 font-bold">Origen</th>
                    <th className="px-2 py-2.5 font-bold">Registrado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detail.rows.map((row) => (
                    <tr key={row.studentId}>
                      <td className="px-2 py-2.5">
                        <p className="font-semibold text-[#102A43]">{row.fullName}</p>
                        <p className="text-xs text-slate-500">{row.program || '—'}</p>
                      </td>
                      <td className="px-2 py-2.5 font-mono text-xs text-slate-600">{row.code}</td>
                      <td className="px-2 py-2.5">
                        <AttendanceBadge status={row.status} />
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">{row.origin ?? '—'}</td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">
                        {row.markedAt ? formatTime(row.markedAt) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {detail.session.status !== 'cerrada' && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
              <p className="flex items-center gap-2 text-sm text-slate-600">
                <CheckCircle2 className="size-4 text-[#1769AA]" /> La sesión sigue activa. Puedes
                cerrarla para completar el historial.
              </p>
              <button
                type="button"
                disabled={pending !== null}
                onClick={() => void closeCurrentSession(detail.session)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#102A43] px-3 py-2 text-xs font-bold text-white hover:bg-[#0b1f33] disabled:opacity-50"
              >
                <StopCircle className="size-3.5" /> Cerrar sesión
              </button>
            </div>
          )}
        </Card>
      )}
    </div>
  )
}
