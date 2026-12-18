'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { AttendanceReportData, AttendanceReportFilters } from '@/shared/contracts/reports'

type TokenProvider = () => Promise<string>
type CourseOption = { id: string; label: string; period: string }

const field =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900'
const card = 'rounded-2xl border border-slate-100 bg-white p-5 shadow-sm'
const statuses = ['presente', 'tardanza', 'ausente', 'justificado'] as const
const statusNames: Record<(typeof statuses)[number] | 'pendiente', string> = {
  presente: 'Presente',
  tardanza: 'Tarde',
  ausente: 'Ausente',
  justificado: 'Justificado',
  pendiente: 'Pendiente',
}

function limaDateKey(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return `${values.year}-${values.month}-${values.day}`
}

function initialFilters(): AttendanceReportFilters {
  const today = limaDateKey(new Date())
  const from = new Date(`${today}T12:00:00Z`)
  from.setUTCDate(from.getUTCDate() - 6)
  return {
    fromDate: from.toISOString().slice(0, 10),
    toDate: today,
    courseId: null,
    academicPeriod: null,
  }
}

async function authorizedFetch(token: TokenProvider, url: string, init?: RequestInit) {
  return fetch(url, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${await token()}`,
      ...(init?.headers ?? {}),
    },
  })
}

function FiltersForm({
  filters,
  courses,
  onApply,
  onShortcut,
}: {
  filters: AttendanceReportFilters
  courses: CourseOption[]
  onApply: (filters: AttendanceReportFilters) => void
  onShortcut: (range: 'week' | 'month') => void
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    onApply({
      fromDate: String(values.get('fromDate') ?? ''),
      toDate: String(values.get('toDate') ?? ''),
      courseId: String(values.get('courseId') ?? '').trim() || null,
      academicPeriod: String(values.get('academicPeriod') ?? '').trim() || null,
    })
  }

  return (
    <form onSubmit={submit} className={`${card} grid gap-4 sm:grid-cols-2 lg:grid-cols-5`}>
      <label className="text-sm font-semibold text-slate-700">
        Desde (Lima)
        <input
          className={field}
          type="date"
          name="fromDate"
          required
          defaultValue={filters.fromDate}
        />
      </label>
      <label className="text-sm font-semibold text-slate-700">
        Hasta (Lima)
        <input className={field} type="date" name="toDate" required defaultValue={filters.toDate} />
      </label>
      <label className="text-sm font-semibold text-slate-700">
        Curso
        {courses.length > 0 ? (
          <select className={field} name="courseId" defaultValue={filters.courseId ?? ''}>
            <option value="">Todos mis cursos</option>
            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.label}
              </option>
            ))}
          </select>
        ) : (
          <input
            className={field}
            name="courseId"
            defaultValue={filters.courseId ?? ''}
            placeholder="Todos (o ingresa el ID)"
            maxLength={128}
          />
        )}
      </label>
      <label className="text-sm font-semibold text-slate-700">
        Periodo académico
        {courses.length > 0 ? (
          <select
            className={field}
            name="academicPeriod"
            defaultValue={filters.academicPeriod ?? ''}
          >
            <option value="">Todos</option>
            {[...new Set(courses.map((course) => course.period))]
              .filter(Boolean)
              .sort()
              .map((period) => (
                <option key={period} value={period}>
                  {period}
                </option>
              ))}
          </select>
        ) : (
          <input
            className={field}
            name="academicPeriod"
            defaultValue={filters.academicPeriod ?? ''}
            placeholder="Todos"
            maxLength={32}
          />
        )}
      </label>
      <div className="flex flex-wrap items-end gap-2">
        <button
          type="submit"
          className="rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95]"
        >
          Consultar
        </button>
        <button
          type="button"
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          onClick={() => onShortcut('week')}
        >
          Semana
        </button>
        <button
          type="button"
          className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          onClick={() => onShortcut('month')}
        >
          Mes
        </button>
      </div>
    </form>
  )
}

function CorrectionControl({
  token,
  sessionId,
  studentId,
  status,
  onSaved,
}: {
  token: TokenProvider
  sessionId: string
  studentId: string
  status: string
  onSaved: () => void
}) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')
  const retry = useRef<{ signature: string; id: string } | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const nextStatus = String(values.get('status') ?? '')
    const reason = String(values.get('reason') ?? '').trim()
    const signature = JSON.stringify([sessionId, studentId, nextStatus, reason])
    if (retry.current?.signature !== signature) {
      retry.current = { signature, id: crypto.randomUUID() }
    }
    setPending(true)
    setFeedback('')
    try {
      const response = await authorizedFetch(token, '/api/academic/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'correct-attendance',
          sessionId,
          studentId,
          status: nextStatus,
          reason,
          requestId: retry.current.id,
        }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'No se pudo corregir la asistencia.')
      retry.current = null
      setFeedback('Corrección registrada y auditada.')
      onSaved()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'No se pudo corregir la asistencia.')
    } finally {
      setPending(false)
    }
  }

  return (
    <details className="mt-1">
      <summary className="cursor-pointer text-xs font-semibold text-[#1769AA]">Corregir</summary>
      <form
        onSubmit={submit}
        className="mt-2 grid gap-2 sm:grid-cols-[150px_minmax(180px,1fr)_auto]"
      >
        <label className="sr-only" aria-label="Nuevo estado">
          Nuevo estado
          <select
            className={field}
            name="status"
            defaultValue={status === 'pendiente' ? 'ausente' : status}
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {statusNames[value]}
              </option>
            ))}
          </select>
        </label>
        <label className="sr-only" aria-label="Motivo de corrección">
          Motivo de corrección
          <input
            className={field}
            name="reason"
            required
            minLength={5}
            maxLength={500}
            placeholder="Motivo obligatorio"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-60"
        >
          {pending ? 'Guardando…' : 'Guardar'}
        </button>
        {feedback && (
          <p role="status" className="text-xs text-slate-600 sm:col-span-3">
            {feedback}
          </p>
        )}
      </form>
    </details>
  )
}

function SessionCard({
  session,
  token,
  onRefresh,
}: {
  session: AttendanceReportData['sessions'][number]
  token: TokenProvider
  onRefresh: () => void
}) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState('')

  async function generateAbsences() {
    setPending(true)
    setFeedback('')
    try {
      const response = await authorizedFetch(token, '/api/academic/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate-absences', sessionId: session.id }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'No se pudieron generar las ausencias.')
      setFeedback(
        `Ausencias procesadas: ${result.created ?? 0} creadas; ${result.existing ?? 0} existentes.`,
      )
      onRefresh()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'No se pudieron generar las ausencias.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className={card}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-[#102A43]">
            {session.courseCode} · {session.courseName}
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            {session.dateKey} · {session.academicPeriod} · {session.teacherName} ·{' '}
            {new Date(session.startsAt).toLocaleTimeString('es-PE', {
              timeZone: 'America/Lima',
              hour: '2-digit',
              minute: '2-digit',
            })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
            {session.status}
          </span>
          {session.canGenerateAbsences && (
            <button
              type="button"
              onClick={() => void generateAbsences()}
              disabled={pending}
              className="rounded-xl bg-[#1769AA] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
            >
              {pending ? 'Procesando…' : 'Generar ausencias'}
            </button>
          )}
        </div>
      </div>
      {session.absencesGeneratedAt && (
        <p className="mt-2 text-xs text-emerald-700">
          Ausencias procesadas el{' '}
          {new Date(session.absencesGeneratedAt).toLocaleString('es-PE', {
            timeZone: 'America/Lima',
          })}
        </p>
      )}
      {feedback && (
        <p role="status" className="mt-2 text-xs text-slate-600">
          {feedback}
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="p-2">Estudiante</th>
              <th className="p-2">Estado</th>
              <th className="p-2">Hora de registro</th>
              <th className="p-2">Origen</th>
              <th className="p-2">Acción</th>
            </tr>
          </thead>
          <tbody>
            {session.roster.map((row) => (
              <tr key={row.studentId} className="border-b border-slate-100">
                <th scope="row" className="p-2 font-semibold text-slate-800">
                  {row.studentName}
                  <span className="block text-xs font-normal text-slate-500">
                    {row.studentCode}
                  </span>
                </th>
                <td className="p-2">{statusNames[row.status]}</td>
                <td className="p-2 text-slate-600">
                  {row.markedAt
                    ? new Date(row.markedAt).toLocaleTimeString('es-PE', {
                        timeZone: 'America/Lima',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—'}
                </td>
                <td className="p-2 text-slate-600">{row.origin ?? '—'}</td>
                <td className="p-2">
                  <CorrectionControl
                    token={token}
                    sessionId={session.id}
                    studentId={row.studentId}
                    status={row.status}
                    onSaved={onRefresh}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {session.roster.length === 0 && (
          <p className="py-4 text-sm text-slate-500">
            No había matrículas vigentes en esta sesión.
          </p>
        )}
      </div>
    </section>
  )
}

function SummaryTable({
  title,
  rows,
}: {
  title: string
  rows: Array<{ label: string; detail: string; rate: number }>
}) {
  return (
    <section className={card}>
      <h3 className="mb-3 font-extrabold text-[#102A43]">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No hay datos para el periodo consultado.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-sm">
            <thead className="border-b text-xs text-slate-500">
              <tr>
                <th className="p-2">Grupo</th>
                <th className="p-2">Detalle</th>
                <th className="p-2">% asistencia</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.label}-${row.detail}`} className="border-b border-slate-100">
                  <th scope="row" className="p-2 font-semibold text-slate-800">
                    {row.label}
                  </th>
                  <td className="p-2 text-slate-600">{row.detail}</td>
                  <td className="p-2">{row.rate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

export default function AttendanceReportsPanel({
  token,
  courses = [],
  administrative = false,
}: {
  token: TokenProvider
  courses?: CourseOption[]
  administrative?: boolean
}) {
  const [filters, setFilters] = useState<AttendanceReportFilters>({
    fromDate: '',
    toDate: '',
    courseId: null,
    academicPeriod: null,
  })
  const [report, setReport] = useState<AttendanceReportData | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setFilters(initialFilters())
  }, [])

  async function load(nextFilters = filters) {
    setFilters(nextFilters)
    setReport(null)
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({
        fromDate: nextFilters.fromDate,
        toDate: nextFilters.toDate,
      })
      if (nextFilters.courseId) params.set('courseId', nextFilters.courseId)
      if (nextFilters.academicPeriod) params.set('academicPeriod', nextFilters.academicPeriod)
      const response = await authorizedFetch(token, `/api/academic/reports?${params}`)
      const result = await response.json()
      if (!response.ok) throw new Error(result.message || 'No se pudo cargar el reporte.')
      setReport(result as AttendanceReportData)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el reporte.')
    } finally {
      setLoading(false)
    }
  }

  async function applyShortcut(range: 'week' | 'month') {
    const today = limaDateKey(new Date())
    const from =
      range === 'week'
        ? new Date(`${today}T12:00:00Z`)
        : new Date(`${today.slice(0, 7)}-01T12:00:00Z`)
    if (range === 'week') {
      from.setUTCDate(from.getUTCDate() - ((from.getUTCDay() + 6) % 7))
    }
    await load({ ...filters, fromDate: from.toISOString().slice(0, 10), toDate: today })
  }

  async function download(format: 'xlsx' | 'pdf') {
    try {
      const params = new URLSearchParams({
        format,
        fromDate: filters.fromDate,
        toDate: filters.toDate,
      })
      if (filters.courseId) params.set('courseId', filters.courseId)
      if (filters.academicPeriod) params.set('academicPeriod', filters.academicPeriod)
      const response = await authorizedFetch(token, `/api/academic/reports/export?${params}`)
      if (!response.ok) {
        const result = await response.json()
        throw new Error(result.message || 'No se pudo descargar el reporte.')
      }
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `asiste-qr-${filters.fromDate}-${filters.toDate}.${format}`
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo descargar el reporte.')
    }
  }

  const counts = report?.summary.counts
  return (
    <div className="space-y-5">
      <FiltersForm
        key={`${filters.fromDate}-${filters.toDate}-${filters.courseId ?? ''}-${filters.academicPeriod ?? ''}`}
        filters={filters}
        courses={courses}
        onApply={(value) => void load(value)}
        onShortcut={(range) => void applyShortcut(range)}
      />
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!report}
          onClick={() => void download('xlsx')}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"
        >
          Descargar Excel
        </button>
        <button
          type="button"
          disabled={!report}
          onClick={() => void download('pdf')}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"
        >
          Descargar PDF
        </button>
        {report && (
          <p className="self-center text-xs text-slate-500">
            Reporte generado{' '}
            {new Date(report.generatedAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })}. El
            sistema también genera ausencias automáticamente al procesar sesiones cerradas mediante
            el tick programado; este botón permite adelantarlas o reintentarlas.
          </p>
        )}
      </div>
      {error && (
        <p role="alert" className={`${card} text-sm font-semibold text-red-700`}>
          {error}
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm text-slate-500">
          Consultando datos…
        </p>
      )}
      {report && !loading && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ['Sesiones', report.summary.sessions],
              ['Estudiantes', report.summary.students],
              ['Ocurrencias', report.summary.eligibleOccurrences],
              ['Asistencia', `${report.summary.attendanceRate}%`],
            ].map(([label, value]) => (
              <div key={label} className={card}>
                <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-extrabold text-[#102A43]">{value}</p>
              </div>
            ))}
          </section>
          <section className={`${card} flex flex-wrap gap-x-5 gap-y-2 text-sm`}>
            {Object.entries(counts ?? {}).map(([status, value]) => (
              <p key={status}>
                <span className="font-semibold">
                  {statusNames[status as keyof typeof statusNames]}:
                </span>{' '}
                {value}
              </p>
            ))}
          </section>
          {administrative && (
            <div className="grid gap-5 xl:grid-cols-2">
              <SummaryTable
                title="Asistencia por docente"
                rows={report.teachers.map((teacher) => ({
                  label: teacher.teacherName,
                  detail: `${teacher.courses} cursos · ${teacher.sessions} sesiones`,
                  rate: teacher.attendanceRate,
                }))}
              />
              <SummaryTable
                title="Asistencia por curso"
                rows={report.courses.map((course) => ({
                  label: `${course.courseCode} · ${course.courseName}`,
                  detail: `${course.teacherName} · ${course.sessions} sesiones`,
                  rate: course.attendanceRate,
                }))}
              />
              <SummaryTable
                title="Asistencia por estudiante"
                rows={report.students.map((student) => ({
                  label: `${student.studentCode} · ${student.studentName}`,
                  detail: `${student.courses} cursos`,
                  rate: student.attendanceRate,
                }))}
              />
              <SummaryTable
                title="Resumen por periodo académico"
                rows={report.periods.map((period) => ({
                  label: period.academicPeriod,
                  detail: `${period.courses} cursos · ${period.sessions} sesiones`,
                  rate: period.attendanceRate,
                }))}
              />
            </div>
          )}
          {!administrative && (
            <SummaryTable
              title="Historial por curso"
              rows={report.courses.map((course) => ({
                label: `${course.courseCode} · ${course.courseName}`,
                detail: `${course.sessions} sesiones · ${course.academicPeriod}`,
                rate: course.attendanceRate,
              }))}
            />
          )}
          <div className="space-y-4">
            <h2 className="text-xl font-extrabold text-[#102A43]">Detalle por sesión</h2>
            {report.sessions.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                token={token}
                onRefresh={() => void load()}
              />
            ))}
          </div>
        </>
      )}
      {!report && !loading && !error && (
        <p className={`${card} text-sm text-slate-600`}>
          Selecciona un rango para consultar los reportes disponibles.
        </p>
      )}
    </div>
  )
}
