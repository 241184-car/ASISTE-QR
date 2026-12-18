'use client'

import { useMemo, useState } from 'react'
import { BookOpen, CalendarDays, GraduationCap, SearchX } from 'lucide-react'
import type { TeacherPanelSnapshot } from '@/shared/contracts/teacher'
import { DAY_NAMES, formatDateKey } from '@/frontend/utils/format'
import { Badge, Card, EmptyState, FilterSelect, SearchField } from './ui'

export function CoursesSection({ snapshot }: { snapshot: TeacherPanelSnapshot }) {
  const [query, setQuery] = useState('')
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return snapshot.courses
    return snapshot.courses.filter((course) =>
      [course.code, course.name, course.period, course.section]
        .join(' ')
        .toLowerCase()
        .includes(term),
    )
  }, [query, snapshot.courses])

  return (
    <Card
      title="Cursos asignados"
      description={`${snapshot.courses.length} curso(s) bajo tu responsabilidad`}
      action={
        <SearchField
          value={query}
          onChange={setQuery}
          label="Buscar cursos"
          placeholder="Buscar por código, nombre o periodo"
        />
      }
    >
      {snapshot.courses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Sin cursos asignados"
          message="Un administrador debe crear el curso y asignarte como docente para que aparezca en tu panel."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin coincidencias"
          message="No encontramos cursos con ese criterio de búsqueda."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((course) => (
            <article
              key={course.id}
              className="rounded-2xl border border-slate-100 bg-slate-50/50 p-4 transition hover:border-blue-200 hover:bg-white"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1769AA]">
                    {course.code}
                  </p>
                  <h3 className="mt-1 text-base font-extrabold leading-5 text-[#102A43]">
                    {course.name}
                  </h3>
                </div>
                <Badge tone={course.status === 'activo' ? 'green' : 'slate'}>
                  {course.status === 'activo' ? 'Activo' : 'Cerrado'}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {course.period}
                {course.cycle ? ` · Ciclo ${course.cycle}` : ''}
                {course.section ? ` · Sección ${course.section}` : ''}
              </p>
              <dl className="mt-4 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Estudiantes
                  </dt>
                  <dd className="mt-0.5 text-xl font-extrabold tabular-nums text-[#102A43]">
                    {course.studentCount}
                  </dd>
                </div>
                <div className="rounded-xl bg-white p-3 ring-1 ring-slate-100">
                  <dt className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Sesiones
                  </dt>
                  <dd className="mt-0.5 text-xl font-extrabold tabular-nums text-[#102A43]">
                    {course.sessionCount}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-500">
                Última sesión:{' '}
                {course.lastSessionDate ? formatDateKey(course.lastSessionDate) : '—'}
              </p>
            </article>
          ))}
        </div>
      )}
    </Card>
  )
}

export function StudentsSection({ snapshot }: { snapshot: TeacherPanelSnapshot }) {
  const [query, setQuery] = useState('')
  const [courseId, setCourseId] = useState('')

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return snapshot.students.filter((student) => {
      if (courseId && !student.courseIds.includes(courseId)) return false
      if (!term) return true
      return [student.fullName, student.code, student.email, student.program]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [courseId, query, snapshot.students])

  return (
    <Card
      title="Estudiantes matriculados"
      description={`${filtered.length} de ${snapshot.students.length} estudiantes`}
      action={
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <SearchField
            value={query}
            onChange={setQuery}
            label="Buscar estudiantes"
            placeholder="Nombre, código o correo"
          />
          <FilterSelect value={courseId} onChange={setCourseId} label="Filtrar por curso">
            <option value="">Todos los cursos</option>
            {snapshot.courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} · {course.name}
              </option>
            ))}
          </FilterSelect>
        </div>
      }
    >
      {snapshot.students.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title="Sin estudiantes matriculados"
          message="Los estudiantes aparecerán cuando el administrador los matricule en tus cursos."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin coincidencias"
          message="Ajusta la búsqueda o el filtro de curso."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2.5 font-bold">Estudiante</th>
                <th className="px-2 py-2.5 font-bold">Código</th>
                <th className="px-2 py-2.5 font-bold">Programa</th>
                <th className="px-2 py-2.5 font-bold">Cursos</th>
                <th className="px-2 py-2.5 font-bold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((student) => (
                <tr key={student.id} className="hover:bg-slate-50/70">
                  <td className="px-2 py-3">
                    <p className="font-bold text-[#102A43]">{student.fullName}</p>
                    <p className="text-xs text-slate-500">{student.email || 'Sin correo'}</p>
                  </td>
                  <td className="px-2 py-3 font-mono text-xs text-slate-600">{student.code}</td>
                  <td className="px-2 py-3 text-slate-600">{student.program || '—'}</td>
                  <td className="px-2 py-3">
                    <div className="flex flex-wrap gap-1">
                      {student.courseLabels.map((label) => (
                        <Badge key={label} tone="blue">
                          {label}
                        </Badge>
                      ))}
                    </div>
                  </td>
                  <td className="px-2 py-3">
                    <Badge tone={student.status === 'activo' ? 'green' : 'slate'}>
                      {student.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

export function SchedulesSection({ snapshot }: { snapshot: TeacherPanelSnapshot }) {
  const [courseId, setCourseId] = useState('')
  const filtered = snapshot.schedules.filter(
    (schedule) => !courseId || schedule.courseId === courseId,
  )

  return (
    <Card
      title="Horarios"
      description={`${filtered.length} bloque(s) semanal(es)`}
      action={
        <FilterSelect value={courseId} onChange={setCourseId} label="Filtrar por curso">
          <option value="">Todos los cursos</option>
          {snapshot.courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.code} · {course.name}
            </option>
          ))}
        </FilterSelect>
      }
    >
      {snapshot.schedules.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Sin horarios registrados"
          message="El administrador debe registrar los bloques de clase de tus cursos."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title="Sin bloques para este curso"
          message="Selecciona otro curso o consulta todos los horarios."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2.5 font-bold">Día</th>
                <th className="px-2 py-2.5 font-bold">Horario</th>
                <th className="px-2 py-2.5 font-bold">Curso</th>
                <th className="px-2 py-2.5 font-bold">Aula</th>
                <th className="px-2 py-2.5 font-bold">Vigencia</th>
                <th className="px-2 py-2.5 font-bold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((schedule) => (
                <tr key={schedule.id} className="hover:bg-slate-50/70">
                  <td className="px-2 py-3 font-semibold text-[#102A43]">
                    {DAY_NAMES[schedule.dayOfWeek] ?? '—'}
                  </td>
                  <td className="px-2 py-3 font-mono text-xs text-slate-700">
                    {schedule.startTime} – {schedule.endTime}
                  </td>
                  <td className="px-2 py-3">
                    <p className="font-bold text-[#102A43]">{schedule.courseCode}</p>
                    <p className="text-xs text-slate-500">{schedule.courseName}</p>
                  </td>
                  <td className="px-2 py-3 text-slate-600">{schedule.classroom || '—'}</td>
                  <td className="px-2 py-3 text-xs text-slate-500">
                    {formatDateKey(schedule.validFrom)}
                    {schedule.validTo ? ` – ${formatDateKey(schedule.validTo)}` : ' en adelante'}
                  </td>
                  <td className="px-2 py-3">
                    <Badge tone={schedule.status === 'activo' ? 'green' : 'slate'}>
                      {schedule.status}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
