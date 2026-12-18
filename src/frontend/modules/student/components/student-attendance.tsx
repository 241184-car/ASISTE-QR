'use client'

import { useMemo, useState } from 'react'
import { CalendarCheck2, ClipboardCheck, Clock3, SearchX, ShieldCheck, UserX } from 'lucide-react'
import type { StudentPanelSnapshot } from '@/shared/contracts/student'
import {
  ATTENDANCE_STATUS_LABELS,
  SESSION_STATUS_LABELS,
  formatDateKey,
  formatTime,
} from '@/frontend/utils/format'
import {
  Badge,
  Card,
  EmptyState,
  FilterSelect,
  SearchField,
} from '@/frontend/modules/teacher/components/ui'

const ORIGIN_LABELS: Record<string, string> = {
  qr: 'QR',
  manual: 'Manual',
  automatico: 'Automático',
}

function AttendanceBadge({ status }: { status: string }) {
  const tone =
    status === 'presente'
      ? 'green'
      : status === 'tardanza'
        ? 'amber'
        : status === 'justificado'
          ? 'blue'
          : 'red'
  return <Badge tone={tone}>{ATTENDANCE_STATUS_LABELS[status] ?? status}</Badge>
}

export function AttendanceSection({ snapshot }: { snapshot: StudentPanelSnapshot }) {
  const [query, setQuery] = useState('')
  const [courseId, setCourseId] = useState('')
  const [status, setStatus] = useState('')
  const [dateKey, setDateKey] = useState('')

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return snapshot.attendance.filter((record) => {
      if (courseId && record.courseId !== courseId) return false
      if (status && record.status !== status) return false
      if (dateKey && record.dateKey !== dateKey) return false
      if (!term) return true
      return [record.courseCode, record.courseName, record.dateKey, record.status]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [courseId, dateKey, query, snapshot.attendance, status])

  const summary = [
    { label: 'Presentes', value: snapshot.stats.present, tone: 'text-emerald-700 bg-emerald-50' },
    { label: 'Tardanzas', value: snapshot.stats.late, tone: 'text-amber-700 bg-amber-50' },
    { label: 'Ausencias', value: snapshot.stats.absent, tone: 'text-red-700 bg-red-50' },
    { label: 'Justificadas', value: snapshot.stats.justified, tone: 'text-sky-700 bg-sky-50' },
  ]

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summary.map((item) => (
          <article
            key={item.label}
            className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm"
          >
            <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">
              {item.label}
            </p>
            <p
              className={
                'mt-2 inline-flex rounded-xl px-3 py-1 text-2xl font-extrabold tabular-nums ' +
                item.tone
              }
            >
              {item.value}
            </p>
          </article>
        ))}
      </div>

      <Card
        title="Mi asistencia"
        description={`${filtered.length} de ${snapshot.attendance.length} registro(s)`}
        action={
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <SearchField
              value={query}
              onChange={setQuery}
              label="Buscar en el historial"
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
            <FilterSelect value={status} onChange={setStatus} label="Filtrar por estado">
              <option value="">Todos los estados</option>
              <option value="presente">Presente</option>
              <option value="tardanza">Tardanza</option>
              <option value="ausente">Ausente</option>
              <option value="justificado">Justificado</option>
            </FilterSelect>
            <label className="block">
              <span className="sr-only">Filtrar por fecha</span>
              <input
                type="date"
                value={dateKey}
                onChange={(event) => setDateKey(event.target.value)}
                className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700 outline-none focus:border-[#1769AA] focus:ring-2 focus:ring-blue-100"
              />
            </label>
          </div>
        }
      >
        {snapshot.attendance.length === 0 ? (
          <EmptyState
            icon={ClipboardCheck}
            title="Aún no tienes registros de asistencia"
            message="Cuando tu docente abra una sesión y registres tu asistencia con el código QR, el historial aparecerá aquí."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Sin registros para los filtros"
            message="Cambia el curso, el estado o la fecha para ampliar la búsqueda."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-2 py-2.5 font-bold">Fecha</th>
                  <th className="px-2 py-2.5 font-bold">Curso</th>
                  <th className="px-2 py-2.5 font-bold">Estado</th>
                  <th className="px-2 py-2.5 font-bold">Origen</th>
                  <th className="px-2 py-2.5 font-bold">Registrado</th>
                  <th className="px-2 py-2.5 font-bold">Sesión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((record) => (
                  <tr key={record.id} className="hover:bg-slate-50/70">
                    <td className="px-2 py-3 font-semibold text-[#102A43]">
                      {formatDateKey(record.dateKey)}
                    </td>
                    <td className="px-2 py-3">
                      <p className="font-bold text-[#102A43]">{record.courseCode}</p>
                      <p className="text-xs text-slate-500">{record.courseName}</p>
                    </td>
                    <td className="px-2 py-3">
                      <AttendanceBadge status={record.status} />
                    </td>
                    <td className="px-2 py-3 text-xs font-semibold text-slate-600">
                      {ORIGIN_LABELS[record.origin] ?? record.origin}
                    </td>
                    <td className="px-2 py-3 text-xs text-slate-600">
                      {formatTime(record.markedAt)}
                    </td>
                    <td className="px-2 py-3">
                      {record.sessionStatus ? (
                        <Badge
                          tone={
                            record.sessionStatus === 'cerrada'
                              ? 'slate'
                              : record.sessionStatus === 'activa'
                                ? 'green'
                                : 'amber'
                          }
                        >
                          {SESSION_STATUS_LABELS[record.sessionStatus] ?? record.sessionStatus}
                        </Badge>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-slate-600">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
          <p>
            Tu asistencia es de solo lectura. Ningún estudiante puede crearla, modificarla ni
            eliminarla desde el navegador: el registro se valida en el servidor.
          </p>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border border-slate-100 bg-white px-4 py-3 text-xs leading-5 text-slate-600 shadow-sm">
          <CalendarCheck2 className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
          <p className="flex items-start gap-1.5">
            <Clock3 className="mt-0.5 size-3.5 shrink-0" />
            Los justificados se conservan como registro aparte y no se suman al porcentaje de
            asistencia efectiva.
          </p>
        </div>
      </div>

      {snapshot.stats.absent > 0 && (
        <p className="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-700">
          <UserX className="size-4" /> Tienes {snapshot.stats.absent} ausencia(s) registrada(s). Si
          corresponde a una justificación, presenta el sustento a tu docente.
        </p>
      )}
    </div>
  )
}
