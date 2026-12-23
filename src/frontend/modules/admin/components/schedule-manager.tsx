'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Loader2,
  MapPin,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { LIMA_DAY_NAMES, limaDateParts } from '@/shared/attendance/rules'
import type {
  AdminPageData,
  AdminRow,
  AdminRowCourse,
  AdminSchedule,
} from '@/shared/contracts/admin'

type TokenProvider = () => Promise<string>

const field =
  'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1769AA] focus:bg-white focus:ring-4 focus:ring-blue-100/80 disabled:cursor-not-allowed disabled:opacity-60'
const invalidField = ' border-red-300 bg-red-50/50 focus:border-red-400 focus:ring-red-100'
const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1769AA] to-[#0f5a94] px-5 py-2.5 text-sm font-bold text-white shadow-[0_12px_24px_-12px_rgba(23,105,170,0.8)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 disabled:cursor-wait disabled:opacity-60'
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60'
const smallActionButton =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50 disabled:cursor-wait disabled:opacity-60'
const card =
  'rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_18px_45px_-30px_rgba(15,42,67,0.35)] sm:p-6'
const cardTitle = 'text-base font-extrabold text-[#102A43] sm:text-lg'

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const
const PILOT_PATTERN = /prueba|piloto|test|demo|ensayo|sandbox/i

type ScheduleFields = {
  startTime: string
  endTime: string
  classroom: string
  validFrom: string
  validTo: string
  status: 'activo' | 'inactivo'
}

type ScheduleFilter = 'all' | 'active' | 'pilot'

type CourseOption = {
  id: string
  code: string
  name: string
  teacherUid?: string
  teacherName?: string
  status?: string
}

type FieldErrors = Partial<
  Record<
    | 'courseId'
    | 'days'
    | 'dayOfWeek'
    | 'startTime'
    | 'endTime'
    | 'classroom'
    | 'validFrom'
    | 'validTo'
    | 'status',
    string
  >
>

async function request<T>(token: TokenProvider, query = '', input?: Record<string, unknown>) {
  const response = await fetch('/api/admin/panel' + query, {
    cache: 'no-store',
    method: input ? 'POST' : 'GET',
    headers: {
      Authorization: 'Bearer ' + (await token()),
      ...(input && { 'Content-Type': 'application/json' }),
    },
    body: input ? JSON.stringify(input) : undefined,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(body.message || 'No se pudo completar la solicitud.')
  return body as T
}

function normalizeSearch(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function isValidDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  )
}

function formatDateKey(value: string | null) {
  if (!value) return 'Indefinida'
  if (!isValidDateKey(value)) return value
  const [year, month, day] = value.split('-')
  return `${day}/${month}/${year}`
}

function timeToMinutes(value: string) {
  const match = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(value)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

function capitalize(value: string) {
  return value ? value[0].toUpperCase() + value.slice(1) : value
}

function validateScheduleFields(values: ScheduleFields): FieldErrors {
  const errors: FieldErrors = {}
  const start = timeToMinutes(values.startTime)
  const end = timeToMinutes(values.endTime)

  if (!values.startTime) errors.startTime = 'Indica la hora de inicio.'
  else if (start === null) errors.startTime = 'Usa el formato HH:MM en America/Lima.'

  if (!values.endTime) errors.endTime = 'Indica la hora de fin.'
  else if (end === null) errors.endTime = 'Usa el formato HH:MM en America/Lima.'
  else if (start !== null && end <= start) {
    errors.endTime = 'La hora de fin debe ser posterior a la hora de inicio.'
  }

  const classroom = values.classroom.trim()
  if (!classroom) errors.classroom = 'Indica el aula del horario.'
  else if (classroom.length > 120) errors.classroom = 'El aula no puede superar 120 caracteres.'

  if (!values.validFrom) errors.validFrom = 'Indica la fecha de inicio de vigencia.'
  else if (!isValidDateKey(values.validFrom)) {
    errors.validFrom = 'La fecha de inicio de vigencia no es válida.'
  }

  if (values.validTo) {
    if (!isValidDateKey(values.validTo)) {
      errors.validTo = 'La fecha final de vigencia no es válida.'
    } else if (
      values.validFrom &&
      isValidDateKey(values.validFrom) &&
      values.validTo < values.validFrom
    ) {
      errors.validTo = 'La vigencia hasta debe ser igual o posterior a la vigencia desde.'
    }
  }

  if (values.status !== 'activo' && values.status !== 'inactivo') {
    errors.status = 'Selecciona un estado válido.'
  }
  return errors
}

function effectiveScheduleStatus(
  schedule: AdminSchedule,
  status: string | undefined,
  todayKey: string,
): 'activo' | 'inactivo' | 'vencido' {
  if (status === 'inactivo') return 'inactivo'
  if (todayKey && schedule.validTo && schedule.validTo < todayKey) return 'vencido'
  return 'activo'
}

function isPilotRow(row: AdminRow) {
  return PILOT_PATTERN.test(
    [row.course?.code, row.course?.name, row.course?.teacherName, row.schedule?.classroom]
      .filter(Boolean)
      .join(' '),
  )
}

function courseFromRow(row: AdminRow): CourseOption | null {
  if (row.course) return { ...row.course, status: row.status }
  const [code, ...rest] = row.title.split(' · ')
  if (!code) return null
  return { id: row.id, code, name: rest.join(' · ') || row.title, status: row.status }
}

async function copyToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Continúa con el respaldo para contextos sin permiso de portapapeles.
  }
  try {
    const textarea = document.createElement('textarea')
    textarea.value = value
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    return copied
  } catch {
    return false
  }
}

function useCourseOptions(token: TokenProvider) {
  const [courses, setCourses] = useState<CourseOption[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      try {
        const collected: CourseOption[] = []
        let cursor: string | undefined
        for (let pageIndex = 0; pageIndex < 20; pageIndex++) {
          const params = new URLSearchParams({ resource: 'courses' })
          if (cursor) params.set('cursor', cursor)
          const page = await request<AdminPageData>(token, '?' + params.toString())
          for (const row of page.rows) {
            const option = courseFromRow(row)
            if (option) collected.push(option)
          }
          if (!page.nextCursor) break
          cursor = page.nextCursor
        }
        if (active) {
          setCourses(
            collected
              .filter((course) => course.status !== 'cerrado')
              .sort(
                (a, b) => a.code.localeCompare(b.code, 'es') || a.name.localeCompare(b.name, 'es'),
              ),
          )
        }
      } catch (reason) {
        if (active) {
          setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los cursos.')
        }
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [token, reload])

  return { courses, loading, error, retry: () => setReload((value) => value + 1) }
}

function FormField({
  label,
  htmlFor,
  error,
  errorId,
  children,
}: {
  label: string
  htmlFor: string
  error?: string
  errorId?: string
  children: ReactNode
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-700">
        {label}
      </label>
      {children}
      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-1.5 flex items-start gap-1 text-xs font-semibold text-red-700"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}

function CoursePicker({
  courses,
  loading,
  error,
  onRetry,
  value,
  onChange,
  errorMessage,
}: {
  courses: CourseOption[]
  loading: boolean
  error: string
  onRetry: () => void
  value: string
  onChange: (courseId: string) => void
  errorMessage?: string
}) {
  const uid = useId()
  const [query, setQuery] = useState('')
  const selected = courses.find((course) => course.id === value)
  const filtered = useMemo(() => {
    const terms = normalizeSearch(query).split(/\s+/).filter(Boolean)
    if (terms.length === 0) return courses
    return courses.filter((course) => {
      const haystack = normalizeSearch(
        [course.code, course.name, course.teacherName].filter(Boolean).join(' '),
      )
      return terms.every((term) => haystack.includes(term))
    })
  }, [courses, query])

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={uid + '-search'} className="block text-sm font-semibold text-slate-700">
          Curso
        </label>
        {selected && (
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-[#1769AA]">
            <span>{selected.code}</span>
            <span className="font-semibold text-slate-600">{selected.name}</span>
          </span>
        )}
      </div>
      <div className="relative mt-1">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          id={uid + '-search'}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar curso por código, nombre o docente…"
          autoComplete="off"
          className={field + ' pl-9'}
        />
      </div>
      <div
        role="listbox"
        aria-label="Cursos disponibles"
        className="mt-2 max-h-56 space-y-1 overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50/60 p-1.5"
      >
        {loading ? (
          <p className="flex items-center gap-2 px-3 py-3 text-xs font-semibold text-slate-500">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Cargando cursos…
          </p>
        ) : error ? (
          <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-xs font-semibold text-red-700">
            {error}
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-bold text-red-700 hover:bg-red-50"
              onClick={onRetry}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Reintentar
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-3 py-3 text-xs font-semibold text-slate-500">
            {courses.length === 0
              ? 'No hay cursos activos disponibles para programar horarios.'
              : 'No hay cursos que coincidan con la búsqueda.'}
          </p>
        ) : (
          filtered.map((course) => {
            const isSelected = course.id === value
            return (
              <button
                key={course.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={
                  'flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition ' +
                  (isSelected
                    ? 'bg-[#1769AA] text-white shadow-sm'
                    : 'bg-white text-slate-700 hover:bg-blue-50')
                }
                onClick={() => onChange(course.id)}
              >
                <span className="min-w-0">
                  <span
                    className={
                      'block text-[11px] font-extrabold uppercase tracking-wide ' +
                      (isSelected ? 'text-blue-100' : 'text-[#1769AA]')
                    }
                  >
                    {course.code}
                  </span>
                  <span className="block truncate font-semibold">{course.name}</span>
                  {course.teacherName && (
                    <span
                      className={
                        'block truncate text-xs ' +
                        (isSelected ? 'text-blue-100/80' : 'text-slate-500')
                      }
                    >
                      Docente: {course.teacherName}
                    </span>
                  )}
                </span>
                {isSelected && <Check className="size-4 shrink-0" aria-hidden="true" />}
              </button>
            )
          })
        )}
      </div>
      {errorMessage && (
        <p
          role="alert"
          className="mt-1.5 flex items-start gap-1 text-xs font-semibold text-red-700"
        >
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {errorMessage}
        </p>
      )}
    </div>
  )
}

const EMPTY_VALUES: ScheduleFields = {
  startTime: '',
  endTime: '',
  classroom: '',
  validFrom: '',
  validTo: '',
  status: 'activo',
}

export function ScheduleCreateForm({
  token,
  onSaved,
}: {
  token: TokenProvider
  onSaved: () => void
}) {
  const uid = useId()
  const [courseId, setCourseId] = useState('')
  const [days, setDays] = useState<number[]>([1])
  const [values, setValues] = useState<ScheduleFields>(EMPTY_VALUES)
  const [touched, setTouched] = useState(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)
  const retry = useRef<{ signature: string; baseId: string } | null>(null)
  const courseOptions = useCourseOptions(token)

  const fieldErrors = validateScheduleFields(values)
  if (!courseId) fieldErrors.courseId = 'Selecciona un curso de la lista.'
  if (days.length === 0) fieldErrors.days = 'Selecciona al menos un día de la semana.'
  const visibleErrors: FieldErrors = touched ? fieldErrors : {}

  function setValue<K extends keyof ScheduleFields>(key: K, value: ScheduleFields[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  function toggleDay(day: number) {
    setDays((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day].sort((a, b) => a - b),
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    setFeedback(null)
    if (Object.keys(fieldErrors).length > 0) return

    const sortedDays = [...days].sort((a, b) => a - b)
    const signature = JSON.stringify({
      courseId,
      days: sortedDays,
      ...values,
    })
    if (retry.current?.signature !== signature) {
      retry.current = { signature, baseId: crypto.randomUUID() }
    }
    const baseId = retry.current.baseId

    setPending(true)
    let savedCount = 0
    const failures: string[] = []
    for (const day of sortedDays) {
      try {
        await request<{ message: string }>(token, '', {
          operation: 'schedule',
          kind: 'schedules',
          requestId: `${baseId}-d${day}`,
          courseId,
          dayOfWeek: day,
          startTime: values.startTime,
          endTime: values.endTime,
          classroom: values.classroom.trim(),
          validFrom: values.validFrom,
          validTo: values.validTo.trim(),
          status: values.status,
        })
        savedCount += 1
      } catch (reason) {
        failures.push(
          capitalize(LIMA_DAY_NAMES[day] ?? String(day)) +
            ': ' +
            (reason instanceof Error ? reason.message : 'No se pudo guardar el horario.'),
        )
      }
    }

    if (failures.length === 0) {
      const dayNames = sortedDays
        .map((day) => capitalize(LIMA_DAY_NAMES[day] ?? String(day)))
        .join(', ')
      retry.current = null
      setCourseId('')
      setDays([1])
      setValues(EMPTY_VALUES)
      setTouched(false)
      setFeedback({
        message: `Horario guardado para ${savedCount} ${savedCount === 1 ? 'día' : 'días'}: ${dayNames}.`,
        error: false,
      })
      onSaved()
    } else {
      if (savedCount > 0) onSaved()
      setFeedback({
        message:
          (savedCount > 0 ? `Se guardaron ${savedCount} de ${sortedDays.length} días. ` : '') +
          failures.join(' · '),
        error: true,
      })
    }
    setPending(false)
  }

  return (
    <form onSubmit={submit} method="post" noValidate className={card}>
      <div className="mb-5 border-b border-slate-100 pb-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">Horarios</p>
        <h2 className={'mt-1 ' + cardTitle}>Crear horario semanal</h2>
        <p className="mt-1 text-xs text-slate-500">
          Busca el curso por código o nombre y elige uno o varios días con el mismo rango horario.
        </p>
      </div>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="sm:col-span-2 lg:col-span-3">
          <CoursePicker
            courses={courseOptions.courses}
            loading={courseOptions.loading}
            error={courseOptions.error}
            onRetry={courseOptions.retry}
            value={courseId}
            onChange={(nextCourseId) => {
              setCourseId(nextCourseId)
              if (touched) setFeedback(null)
            }}
            errorMessage={visibleErrors.courseId}
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-3">
          <p className="text-sm font-semibold text-slate-700" id={uid + '-days-label'}>
            Días de la semana (patrón semanal)
          </p>
          <div
            role="group"
            aria-labelledby={uid + '-days-label'}
            className="mt-1.5 flex flex-wrap gap-2"
          >
            {DAY_ORDER.map((day) => {
              const checked = days.includes(day)
              const label = capitalize(LIMA_DAY_NAMES[day])
              return (
                <button
                  key={day}
                  type="button"
                  aria-pressed={checked}
                  className={
                    'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ' +
                    (checked
                      ? 'border-[#1769AA] bg-[#1769AA] text-white shadow-sm'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-[#1769AA]')
                  }
                  onClick={() => toggleDay(day)}
                >
                  {checked && <Check className="size-3.5" aria-hidden="true" />}
                  {label}
                </button>
              )
            })}
          </div>
          {visibleErrors.days && (
            <p
              role="alert"
              className="mt-1.5 flex items-start gap-1 text-xs font-semibold text-red-700"
            >
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              {visibleErrors.days}
            </p>
          )}
        </div>

        <FormField
          label="Hora de inicio"
          htmlFor={uid + '-start'}
          error={visibleErrors.startTime}
          errorId={uid + '-start-error'}
        >
          <input
            id={uid + '-start'}
            className={field + (visibleErrors.startTime ? invalidField : '')}
            type="time"
            value={values.startTime}
            onChange={(event) => setValue('startTime', event.target.value)}
            aria-invalid={Boolean(visibleErrors.startTime)}
            aria-describedby={visibleErrors.startTime ? uid + '-start-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Hora de fin"
          htmlFor={uid + '-end'}
          error={visibleErrors.endTime}
          errorId={uid + '-end-error'}
        >
          <input
            id={uid + '-end'}
            className={field + (visibleErrors.endTime ? invalidField : '')}
            type="time"
            value={values.endTime}
            onChange={(event) => setValue('endTime', event.target.value)}
            aria-invalid={Boolean(visibleErrors.endTime)}
            aria-describedby={visibleErrors.endTime ? uid + '-end-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Aula"
          htmlFor={uid + '-classroom'}
          error={visibleErrors.classroom}
          errorId={uid + '-classroom-error'}
        >
          <input
            id={uid + '-classroom'}
            className={field + (visibleErrors.classroom ? invalidField : '')}
            value={values.classroom}
            onChange={(event) => setValue('classroom', event.target.value)}
            placeholder="Ej. A-101"
            maxLength={120}
            aria-invalid={Boolean(visibleErrors.classroom)}
            aria-describedby={visibleErrors.classroom ? uid + '-classroom-error' : undefined}
            required
          />
        </FormField>

        <FormField
          label="Vigencia desde"
          htmlFor={uid + '-from'}
          error={visibleErrors.validFrom}
          errorId={uid + '-from-error'}
        >
          <input
            id={uid + '-from'}
            className={field + (visibleErrors.validFrom ? invalidField : '')}
            type="date"
            value={values.validFrom}
            onChange={(event) => setValue('validFrom', event.target.value)}
            aria-invalid={Boolean(visibleErrors.validFrom)}
            aria-describedby={visibleErrors.validFrom ? uid + '-from-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Vigencia hasta (opcional)"
          htmlFor={uid + '-to'}
          error={visibleErrors.validTo}
          errorId={uid + '-to-error'}
        >
          <input
            id={uid + '-to'}
            className={field + (visibleErrors.validTo ? invalidField : '')}
            type="date"
            value={values.validTo}
            min={isValidDateKey(values.validFrom) ? values.validFrom : undefined}
            onChange={(event) => setValue('validTo', event.target.value)}
            aria-invalid={Boolean(visibleErrors.validTo)}
            aria-describedby={visibleErrors.validTo ? uid + '-to-error' : undefined}
          />
        </FormField>
        <FormField
          label="Estado"
          htmlFor={uid + '-status'}
          error={visibleErrors.status}
          errorId={uid + '-status-error'}
        >
          <select
            id={uid + '-status'}
            className={field + (visibleErrors.status ? invalidField : '')}
            value={values.status}
            onChange={(event) => setValue('status', event.target.value as ScheduleFields['status'])}
            aria-invalid={Boolean(visibleErrors.status)}
            aria-describedby={visibleErrors.status ? uid + '-status-error' : undefined}
          >
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
          </select>
        </FormField>

        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
          <button className={primaryButton} type="submit">
            {pending
              ? 'Guardando horarios…'
              : days.length > 1
                ? `Guardar ${days.length} horarios`
                : 'Guardar horario'}
          </button>
          {touched && Object.keys(fieldErrors).length > 0 && (
            <p role="alert" className="text-xs font-semibold text-red-700">
              Revisa los campos marcados antes de guardar.
            </p>
          )}
        </div>
      </fieldset>
      {feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={
            'mt-4 rounded-2xl px-4 py-3 text-sm font-semibold ' +
            (feedback.error
              ? 'border border-red-200 bg-red-50 text-red-700'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-700')
          }
        >
          {feedback.message}
        </p>
      )}
    </form>
  )
}

function ScheduleEditForm({
  token,
  row,
  schedule,
  onDone,
  onCancel,
}: {
  token: TokenProvider
  row: AdminRow
  schedule: AdminSchedule
  onDone: (message: string) => void
  onCancel: () => void
}) {
  const uid = useId()
  const [courseId, setCourseId] = useState(schedule.courseId)
  const [dayOfWeek, setDayOfWeek] = useState(String(schedule.dayOfWeek))
  const [values, setValues] = useState<ScheduleFields>({
    startTime: schedule.startTime.slice(0, 5),
    endTime: schedule.endTime.slice(0, 5),
    classroom: schedule.classroom,
    validFrom: schedule.validFrom,
    validTo: schedule.validTo ?? '',
    status: row.status === 'inactivo' ? 'inactivo' : 'activo',
  })
  const [touched, setTouched] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const courseOptions = useCourseOptions(token)
  const editCourseOptions = useMemo(() => {
    const current = row.course
    if (!current || courseOptions.courses.some((course) => course.id === current.id)) {
      return courseOptions.courses
    }
    return [{ ...current, status: row.status }, ...courseOptions.courses]
  }, [courseOptions.courses, row.course, row.status])

  const fieldErrors = validateScheduleFields(values)
  if (!courseId) fieldErrors.courseId = 'Selecciona un curso de la lista.'
  if (!/^[0-6]$/.test(dayOfWeek)) {
    fieldErrors.dayOfWeek = 'Selecciona un día válido de la semana.'
  }
  const visibleErrors: FieldErrors = touched ? fieldErrors : {}

  function setValue<K extends keyof ScheduleFields>(key: K, value: ScheduleFields[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTouched(true)
    setError('')
    if (Object.keys(fieldErrors).length > 0) return
    setPending(true)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'update-schedule',
        scheduleId: row.id,
        courseId,
        dayOfWeek: Number(dayOfWeek),
        startTime: values.startTime,
        endTime: values.endTime,
        classroom: values.classroom.trim(),
        validFrom: values.validFrom,
        validTo: values.validTo.trim(),
        status: values.status,
      })
      onDone(result.message)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el horario.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      method="post"
      noValidate
      className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <fieldset disabled={pending} className="contents">
        <div className="sm:col-span-2 lg:col-span-4">
          <CoursePicker
            courses={editCourseOptions}
            loading={courseOptions.loading}
            error={courseOptions.error}
            onRetry={courseOptions.retry}
            value={courseId}
            onChange={(nextCourseId) => {
              setCourseId(nextCourseId)
              setError('')
            }}
            errorMessage={visibleErrors.courseId}
          />
        </div>
        <FormField
          label="Día de la semana"
          htmlFor={uid + '-day'}
          error={visibleErrors.dayOfWeek}
          errorId={uid + '-day-error'}
        >
          <select
            id={uid + '-day'}
            className={field + (visibleErrors.dayOfWeek ? invalidField : '')}
            value={dayOfWeek}
            onChange={(event) => setDayOfWeek(event.target.value)}
            aria-invalid={Boolean(visibleErrors.dayOfWeek)}
          >
            {LIMA_DAY_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {capitalize(name)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField
          label="Hora de inicio"
          htmlFor={uid + '-start'}
          error={visibleErrors.startTime}
          errorId={uid + '-start-error'}
        >
          <input
            id={uid + '-start'}
            className={field + (visibleErrors.startTime ? invalidField : '')}
            type="time"
            value={values.startTime}
            onChange={(event) => setValue('startTime', event.target.value)}
            aria-invalid={Boolean(visibleErrors.startTime)}
            aria-describedby={visibleErrors.startTime ? uid + '-start-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Hora de fin"
          htmlFor={uid + '-end'}
          error={visibleErrors.endTime}
          errorId={uid + '-end-error'}
        >
          <input
            id={uid + '-end'}
            className={field + (visibleErrors.endTime ? invalidField : '')}
            type="time"
            value={values.endTime}
            onChange={(event) => setValue('endTime', event.target.value)}
            aria-invalid={Boolean(visibleErrors.endTime)}
            aria-describedby={visibleErrors.endTime ? uid + '-end-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Aula"
          htmlFor={uid + '-classroom'}
          error={visibleErrors.classroom}
          errorId={uid + '-classroom-error'}
        >
          <input
            id={uid + '-classroom'}
            className={field + (visibleErrors.classroom ? invalidField : '')}
            value={values.classroom}
            onChange={(event) => setValue('classroom', event.target.value)}
            maxLength={120}
            aria-invalid={Boolean(visibleErrors.classroom)}
            aria-describedby={visibleErrors.classroom ? uid + '-classroom-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Vigencia desde"
          htmlFor={uid + '-from'}
          error={visibleErrors.validFrom}
          errorId={uid + '-from-error'}
        >
          <input
            id={uid + '-from'}
            className={field + (visibleErrors.validFrom ? invalidField : '')}
            type="date"
            value={values.validFrom}
            onChange={(event) => setValue('validFrom', event.target.value)}
            aria-invalid={Boolean(visibleErrors.validFrom)}
            aria-describedby={visibleErrors.validFrom ? uid + '-from-error' : undefined}
            required
          />
        </FormField>
        <FormField
          label="Vigencia hasta (opcional)"
          htmlFor={uid + '-to'}
          error={visibleErrors.validTo}
          errorId={uid + '-to-error'}
        >
          <input
            id={uid + '-to'}
            className={field + (visibleErrors.validTo ? invalidField : '')}
            type="date"
            value={values.validTo}
            min={isValidDateKey(values.validFrom) ? values.validFrom : undefined}
            onChange={(event) => setValue('validTo', event.target.value)}
            aria-invalid={Boolean(visibleErrors.validTo)}
            aria-describedby={visibleErrors.validTo ? uid + '-to-error' : undefined}
          />
        </FormField>
        <FormField
          label="Estado"
          htmlFor={uid + '-status'}
          error={visibleErrors.status}
          errorId={uid + '-status-error'}
        >
          <select
            id={uid + '-status'}
            className={field + (visibleErrors.status ? invalidField : '')}
            value={values.status}
            onChange={(event) => setValue('status', event.target.value as ScheduleFields['status'])}
          >
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
          </select>
        </FormField>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-4">
          <button className={primaryButton} type="submit">
            {pending ? 'Guardando…' : 'Guardar cambios'}
          </button>
          <button type="button" className={secondaryButton} onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
      {touched && Object.keys(fieldErrors).length > 0 && (
        <p role="alert" className="text-xs font-semibold text-red-700 sm:col-span-2 lg:col-span-4">
          Revisa los campos marcados para guardar el horario.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2 lg:col-span-4">
          {error}
        </p>
      )}
    </form>
  )
}

function ScheduleStatusPill({ status }: { status: 'activo' | 'inactivo' | 'vencido' }) {
  const tone =
    status === 'activo'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/10'
      : status === 'inactivo'
        ? 'bg-slate-100 text-slate-600 ring-slate-500/10'
        : 'bg-amber-50 text-amber-800 ring-amber-600/10'
  const label = status === 'activo' ? 'Activo' : status === 'inactivo' ? 'Inactivo' : 'Vencido'
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ' +
        tone
      }
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {label}
    </span>
  )
}

function CopyIdButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    const ok = await copyToClipboard(value)
    setCopied(ok)
    if (ok) window.setTimeout(() => setCopied(false), 1800)
  }
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={() => void copy()}
      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#1769AA]"
    >
      <Copy className="size-3.5" aria-hidden="true" />
      {copied ? 'Copiado' : 'Copiar ID'}
    </button>
  )
}

function ScheduleRow({
  token,
  row,
  schedule,
  todayKey,
  onSaved,
}: {
  token: TokenProvider
  row: AdminRow
  schedule: AdminSchedule
  todayKey: string
  onSaved: () => void
}) {
  const [pending, setPending] = useState(false)
  const [editing, setEditing] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!menuOpen) return
    function close(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menuOpen])

  async function changeStatus() {
    const status = row.status === 'activo' ? 'inactivo' : 'activo'
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'schedule-status',
        scheduleId: row.id,
        status,
      })
      setFeedback({ message: result.message, error: false })
      onSaved()
    } catch (reason) {
      setFeedback({
        message: reason instanceof Error ? reason.message : 'No se pudo cambiar el estado.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  async function remove() {
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'delete-schedule',
        scheduleId: row.id,
      })
      setConfirmDelete(false)
      setFeedback({ message: result.message, error: false })
      onSaved()
    } catch (reason) {
      setFeedback({
        message: reason instanceof Error ? reason.message : 'No se pudo eliminar el horario.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  async function copyScheduleId() {
    setMenuOpen(false)
    const ok = await copyToClipboard(row.id)
    setFeedback({
      message: ok ? 'ID del horario copiado al portapapeles.' : 'No se pudo copiar el ID.',
      error: !ok,
    })
  }

  const dayName = LIMA_DAY_NAMES[schedule.dayOfWeek] ?? 'Día ' + schedule.dayOfWeek
  const timeRange = schedule.startTime.slice(0, 5) + ' – ' + schedule.endTime.slice(0, 5)
  const status = effectiveScheduleStatus(schedule, row.status, todayKey)

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-3.5 transition hover:border-blue-100 hover:bg-white">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <span className="inline-flex min-w-[96px] items-center gap-1.5 font-extrabold text-[#102A43]">
            <CalendarDays className="size-4 text-[#1769AA]" aria-hidden="true" />
            <span className="capitalize">{dayName}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-bold text-[#102A43]">
            <Clock className="size-4 text-slate-400" aria-hidden="true" />
            {timeRange}
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <MapPin className="size-4 text-slate-400" aria-hidden="true" />
            {schedule.classroom || 'Sin aula'}
          </span>
          <span className="text-xs text-slate-500">
            Vigencia:{' '}
            <span className="font-semibold text-slate-700">
              {formatDateKey(schedule.validFrom)}
            </span>{' '}
            →{' '}
            <span className="font-semibold text-slate-700">
              {schedule.validTo ? formatDateKey(schedule.validTo) : 'Indefinida'}
            </span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ScheduleStatusPill status={status} />
          <button
            type="button"
            disabled={pending}
            className={smallActionButton}
            aria-expanded={editing}
            onClick={() => setEditing((value) => !value)}
          >
            <Pencil className="size-3.5" aria-hidden="true" />
            {editing ? 'Cerrar edición' : 'Editar'}
          </button>
          <button
            type="button"
            disabled={pending}
            className={smallActionButton}
            onClick={() => void changeStatus()}
          >
            {row.status === 'activo' ? 'Desactivar' : 'Activar'}
          </button>
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              disabled={pending}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className={smallActionButton}
              onClick={() => setMenuOpen((value) => !value)}
            >
              Más
              <ChevronDown className="size-3.5" aria-hidden="true" />
            </button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl shadow-slate-900/10"
              >
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  onClick={() => void copyScheduleId()}
                >
                  <Copy className="size-3.5" aria-hidden="true" />
                  Copiar ID
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-red-700 transition hover:bg-red-50"
                  onClick={() => {
                    setMenuOpen(false)
                    setEditing(false)
                    setConfirmDelete(true)
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Eliminar horario
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={
            'mt-2 text-xs font-semibold ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')
          }
        >
          {feedback.message}
        </p>
      )}

      {confirmDelete && (
        <div
          role="alertdialog"
          aria-label="Confirmar eliminación de horario"
          className="mt-3 flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50/80 p-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <p className="text-xs font-semibold text-red-800">
            ¿Eliminar este horario? Esta acción no se puede deshacer.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
              onClick={() => setConfirmDelete(false)}
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={pending}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
              onClick={() => void remove()}
            >
              {pending ? 'Eliminando…' : 'Sí, eliminar'}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <ScheduleEditForm
          token={token}
          row={row}
          schedule={schedule}
          onCancel={() => setEditing(false)}
          onDone={(message) => {
            setEditing(false)
            setFeedback({ message, error: false })
            onSaved()
          }}
        />
      )}
    </div>
  )
}

export function ScheduleManager({
  token,
  rows,
  cursor,
  nextCursor,
  onNavigate,
  onSaved,
}: {
  token: TokenProvider
  rows: AdminRow[]
  cursor?: string
  nextCursor: string | null
  onNavigate: (cursor?: string) => void
  onSaved: () => void
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<ScheduleFilter>('all')
  const [todayKey, setTodayKey] = useState('')

  useEffect(() => {
    setTodayKey(limaDateParts(new Date()).dateKey)
  }, [])

  const schedules = useMemo(
    () => rows.flatMap((row) => (row.schedule ? [{ row, schedule: row.schedule }] : [])),
    [rows],
  )
  const terms = useMemo(() => normalizeSearch(query).split(/\s+/).filter(Boolean), [query])

  const filters: Array<{ key: ScheduleFilter; label: string; count: number }> = useMemo(
    () => [
      { key: 'all', label: 'Todos', count: schedules.length },
      {
        key: 'active',
        label: 'Activos',
        count: schedules.filter(
          ({ row, schedule }) =>
            effectiveScheduleStatus(schedule, row.status, todayKey) === 'activo',
        ).length,
      },
      {
        key: 'pilot',
        label: 'Pruebas / Piloto',
        count: schedules.filter(({ row }) => isPilotRow(row)).length,
      },
    ],
    [schedules, todayKey],
  )

  const filtered = useMemo(() => {
    return schedules.filter(({ row, schedule }) => {
      if (
        filter === 'active' &&
        effectiveScheduleStatus(schedule, row.status, todayKey) !== 'activo'
      ) {
        return false
      }
      if (filter === 'pilot' && !isPilotRow(row)) return false
      if (terms.length === 0) return true
      const dayName = LIMA_DAY_NAMES[schedule.dayOfWeek] ?? ''
      const haystack = normalizeSearch(
        [
          row.course?.code,
          row.course?.name,
          row.course?.teacherName,
          schedule.classroom,
          dayName,
          schedule.startTime,
          schedule.endTime,
        ]
          .filter(Boolean)
          .join(' '),
      )
      return terms.every((term) => haystack.includes(term))
    })
  }, [schedules, filter, terms, todayKey])

  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        courseId: string
        course?: AdminRowCourse
        rows: Array<{ row: AdminRow; schedule: AdminSchedule }>
      }
    >()
    for (const entry of filtered) {
      const courseId = entry.schedule.courseId
      const current = map.get(courseId) ?? {
        courseId,
        course: entry.row.course,
        rows: [],
      }
      if (!current.course && entry.row.course) current.course = entry.row.course
      current.rows.push(entry)
      map.set(courseId, current)
    }
    const dayIndex = (day: number) => {
      const index = DAY_ORDER.indexOf(day as (typeof DAY_ORDER)[number])
      return index === -1 ? 99 : index
    }
    return [...map.values()]
      .map((group) => ({
        ...group,
        rows: [...group.rows].sort(
          (a, b) =>
            dayIndex(a.schedule.dayOfWeek) - dayIndex(b.schedule.dayOfWeek) ||
            a.schedule.startTime.localeCompare(b.schedule.startTime) ||
            a.row.id.localeCompare(b.row.id),
        ),
      }))
      .sort((a, b) => {
        const codeA = a.course?.code ?? ''
        const codeB = b.course?.code ?? ''
        return (
          codeA.localeCompare(codeB, 'es') ||
          (a.course?.name ?? '').localeCompare(b.course?.name ?? '', 'es') ||
          a.courseId.localeCompare(b.courseId)
        )
      })
  }, [filtered])

  const hasActiveFilters = filter !== 'all' || query.trim().length > 0
  function clearFilters() {
    setQuery('')
    setFilter('all')
  }

  return (
    <section className={card} aria-label="Horarios">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-blue-50 text-[#1769AA]">
            <Clock className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className={cardTitle}>Horarios programados</h2>
            <p className="text-sm text-slate-500">
              Agrupados por curso y ordenados por día. Los IDs técnicos quedan ocultos en «Copiar
              ID».
            </p>
          </div>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
          {schedules.length} {schedules.length === 1 ? 'horario' : 'horarios'}
        </span>
      </div>

      <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filtrar horarios" className="flex flex-wrap gap-1.5">
          {filters.map((item) => {
            const active = filter === item.key
            return (
              <button
                key={item.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.key)}
                className={
                  'inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ' +
                  (active
                    ? 'border-[#1769AA] bg-[#1769AA] text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-blue-200 hover:bg-blue-50 hover:text-[#1769AA]')
                }
              >
                {item.label}
                <span
                  className={
                    'rounded-full px-1.5 py-0.5 text-[10px] font-extrabold ' +
                    (active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500')
                  }
                >
                  {item.count}
                </span>
              </button>
            )
          })}
        </div>
        <div className="relative lg:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar curso, aula o día…"
            aria-label="Buscar horarios por curso, aula o día"
            className={field + ' mt-0 pl-9'}
          />
        </div>
      </div>

      {schedules.length === 0 ? (
        <p className="text-sm text-slate-600">
          {cursor ? 'Esta página no contiene horarios.' : 'No hay horarios registrados.'}
        </p>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-8 text-center">
          <p className="text-sm font-semibold text-slate-600">
            No hay horarios que coincidan con el filtro o la búsqueda.
          </p>
          {hasActiveFilters && (
            <button type="button" className={secondaryButton + ' mt-3'} onClick={clearFilters}>
              <X className="size-4" aria-hidden="true" />
              Limpiar filtros
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {groups.map((group) => (
            <div key={group.courseId}>
              <div className="mb-2.5 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm font-extrabold text-[#102A43]">
                    {group.course ? (
                      <>
                        <span className="text-[#1769AA]">{group.course.code}</span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span>{group.course.name}</span>
                      </>
                    ) : (
                      <span>Curso sin datos disponibles</span>
                    )}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {group.course?.teacherName
                      ? 'Docente: ' + group.course.teacherName
                      : 'Docente no disponible'}
                    <span aria-hidden="true"> · </span>
                    {group.rows.length} {group.rows.length === 1 ? 'horario' : 'horarios'}
                  </p>
                </div>
                <CopyIdButton value={group.courseId} label="Copiar ID del curso" />
              </div>
              <div className="space-y-2">
                {group.rows.map(({ row, schedule }) => (
                  <ScheduleRow
                    key={row.id}
                    token={token}
                    row={row}
                    schedule={schedule}
                    todayKey={todayKey}
                    onSaved={onSaved}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      {(cursor || nextCursor) && (
        <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold text-[#1769AA]">
          {cursor && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
              onClick={() => onNavigate(undefined)}
            >
              Primera página
            </button>
          )}
          {nextCursor && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-xl bg-[#1769AA] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#125b95]"
              onClick={() => onNavigate(nextCursor)}
            >
              Siguiente página
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </section>
  )
}
