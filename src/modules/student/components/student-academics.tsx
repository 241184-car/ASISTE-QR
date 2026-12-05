'use client'

import { useMemo, useState } from 'react'
import { BookOpen, CalendarDays, GraduationCap, Mail, SearchX, UserRound } from 'lucide-react'
import type { StudentPanelSnapshot } from '../student-data'
import { DAY_NAMES, formatDateKey } from '@/modules/teacher/format'
import { Badge, Card, EmptyState, FilterSelect, SearchField } from '@/modules/teacher/components/ui'
import { isoDateKey } from './student-ui'

export function CoursesSection({ snapshot }: { snapshot: StudentPanelSnapshot }) {
  const [query, setQuery] = useState('')
  const [enrollment, setEnrollment] = useState('')

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return snapshot.courses.filter((course) => {
      if (enrollment && course.enrollmentStatus !== enrollment) return false
      if (!term) return true
      return [course.code, course.name, course.teacherName, course.period, course.section]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [enrollment, query, snapshot.courses])

  return (
    <Card
      title="Mis cursos"
      description={`${filtered.length} de ${snapshot.courses.length} matrícula(s)`}
      action={
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <SearchField
            value={query}
            onChange={setQuery}
            label="Buscar cursos"
            placeholder="Código, curso o docente"
          />
          <FilterSelect value={enrollment} onChange={setEnrollment} label="Filtrar por matrícula">
            <option value="">Todas las matrículas</option>
            <option value="activo">Activas</option>
            <option value="retirado">Retiradas</option>
          </FilterSelect>
        </div>
      }
    >
      {snapshot.courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Sin cursos matriculados"
          message="Administración debe registrar tu matrícula en los cursos del periodo. Cuando lo haga, verás aquí al docente y los horarios."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin coincidencias"
          message="Ajusta la búsqueda o el filtro de matrícula."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((course) => (
            <article
              key={course.id}
              className="flex flex-col rounded-2xl border border-slate-100 bg-slate-50/40 p-4 transition hover:border-blue-200 hover:bg-white"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1769AA]">
                    {course.code}
                  </p>
                  <h3 className="mt-1 text-base font-extrabold leading-5 text-[#102A43]">
                    {course.name}
                  </h3>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge tone={course.status === 'activo' ? 'green' : 'slate'}>
                    {course.status === 'activo' ? 'Curso activo' : 'Curso cerrado'}
                  </Badge>
                  {course.enrollmentStatus !== 'activo' && (
                    <Badge tone="red">Matrícula retirada</Badge>
                  )}
                </div>
              </div>

              <p className="mt-2 text-xs text-slate-500">
                {course.period || 'Periodo sin definir'}
                {course.cycle ? ` · Ciclo ${course.cycle}` : ''}
                {course.section ? ` · Sección ${course.section}` : ''}
              </p>

              <div className="mt-4 rounded-xl border border-slate-100 bg-white p-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <UserRound className="size-3.5" /> Docente
                </p>
                <p className="mt-1 text-sm font-bold text-[#102A43]">{course.teacherName}</p>
                {course.teacherEmail && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <Mail className="size-3" /> {course.teacherEmail}
                  </p>
                )}
                {course.teacherDepartment && (
                  <p className="mt-0.5 text-xs text-slate-500">{course.teacherDepartment}</p>
                )}
              </div>

              <div className="mt-3">
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                  <CalendarDays className="size-3.5" /> Horarios
                </p>
                {course.schedules.length === 0 ? (
                  <p className="mt-1.5 rounded-lg bg-white px-3 py-2 text-xs text-slate-500 ring-1 ring-slate-100">
                    Horario pendiente de registro.
                  </p>
                ) : (
                  <ul className="mt-1.5 space-y-1.5">
                    {course.schedules.map((schedule) => (
                      <li
                        key={schedule.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-100"
                      >
                        <span className="font-bold text-[#102A43]">
                          {DAY_NAMES[schedule.dayOfWeek] ?? 'Día'}
                        </span>
                        <span className="font-mono font-semibold text-slate-600">
                          {schedule.startTime} – {schedule.endTime}
                        </span>
                        <span className="text-slate-500">
                          {schedule.classroom || 'Aula por definir'}
                        </span>
                        {schedule.status !== 'activo' && <Badge tone="slate">Inactivo</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="mt-auto pt-4">
                <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Asistencia del curso</span>
                  <span className="tabular-nums">{course.attendanceRate}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-200/70">
                  <div
                    className="h-full rounded-full bg-[#1769AA]"
                    style={{ width: `${course.attendanceRate}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Badge tone="green">{course.present} presentes</Badge>
                  <Badge tone="amber">{course.late} tardanzas</Badge>
                  <Badge tone="red">{course.absent} ausencias</Badge>
                  <Badge tone="blue">{course.justified} justificadas</Badge>
                </div>
                <p className="mt-2 text-[11px] text-slate-400">
                  Matrícula: {formatDateKey(isoDateKey(course.enrolledAt))} · {course.totalRecords}{' '}
                  registro(s)
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      {snapshot.courses.length > 0 && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-xs leading-5 text-slate-600">
          <GraduationCap className="size-4 shrink-0 text-[#1769AA]" />
          La información académica y los horarios son administrados por la institución. Si detectas
          un error, contacta a tu docente o a administración.
        </p>
      )}
    </Card>
  )
}
