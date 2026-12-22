'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Clock3,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  LogOut,
  QrCode,
  RefreshCw,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { signOutApp } from '@/frontend/modules/authentication/services/auth-client'
import { LIMA_DAY_NAMES } from '@/shared/attendance/rules'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { TEACHER_DEPARTMENTS } from '@/shared/constants/departments'
import type { AdminPageData, AdminResource, AdminRow } from '@/shared/contracts/admin'
import AttendanceReportsPanel from '@/frontend/modules/reports/components/attendance-reports-panel'
import { QrMonitor } from '@/frontend/modules/attendance/components/qr-monitor'

const sections = {
  users: { title: 'Cuentas', icon: Users },
  teachers: { title: 'Docentes', icon: Users },
  students: { title: 'Estudiantes', icon: GraduationCap },
  courses: { title: 'Cursos', icon: BookOpen },
  enrollments: { title: 'Matrículas', icon: ClipboardList },
  notifications: { title: 'Avisos', icon: Bell },
  schedules: { title: 'Horarios', icon: Clock },
  settings: { title: 'Ajustes', icon: Settings },
} satisfies Record<AdminResource, { title: string; icon: typeof Users }>

/**
 * Secciones del panel administrativo.
 * "overview" es la nueva portada tipo dashboard: resume los módulos y permite saltar
 * directamente a cada área de gestión. Las demás secciones conservan su funcionalidad actual.
 */
const adminSections = {
  overview: { title: 'Resumen general', icon: LayoutDashboard },
  ...sections,
  monitor: { title: 'Monitor QR', icon: QrCode },
  reports: { title: 'Reportes de asistencia', icon: ClipboardList },
}
type AdminSectionKey = AdminResource | 'monitor' | 'reports' | 'overview'

/**
 * Texto de apoyo que aparece bajo el título de cada módulo.
 * Facilita que cualquier administrador entienda qué hace cada sección sin abrirla.
 */
const sectionDescriptions: Record<AdminSectionKey, string> = {
  overview: 'Vista general del ecosistema académico y accesos directos a la gestión diaria.',
  users: 'Consulta las cuentas registradas, sus roles y el estado de verificación.',
  teachers: 'Revisa, aprueba, rechaza o desactiva las cuentas docentes.',
  students: 'Administra los perfiles académicos de los estudiantes.',
  courses: 'Crea y revisa los cursos, periodos y códigos de matrícula.',
  enrollments: 'Matricula estudiantes en cursos y verifica las matrículas activas.',
  notifications: 'Envía avisos y consulta el historial de notificaciones.',
  schedules: 'Programa horarios por curso, día, aula y vigencia.',
  settings: 'Define los minutos de presencia, tardanza y vigencia del código QR.',
  monitor: 'Supervisa en tiempo real las sesiones activas y los códigos QR.',
  reports: 'Genera reportes de asistencia por rango de fechas y curso.',
}

/**
 * Navegación agrupada por propósito. Mantiene el menú ordenado y reduce la carga visual
 * en comparación con una lista plana de diez opciones.
 */
const navGroups: Array<{ label: string; keys: AdminSectionKey[] }> = [
  { label: 'Vista general', keys: ['overview'] },
  {
    label: 'Gestión académica',
    keys: ['users', 'teachers', 'students', 'courses', 'enrollments', 'schedules'],
  },
  {
    label: 'Control y seguimiento',
    keys: ['notifications', 'monitor', 'reports', 'settings'],
  },
]

const field =
  'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1769AA] focus:bg-white focus:ring-4 focus:ring-blue-100/80'
const button =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1769AA] to-[#0f5a94] px-5 py-2.5 text-sm font-bold text-white shadow-[0_12px_24px_-12px_rgba(23,105,170,0.8)] transition hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 disabled:cursor-wait disabled:opacity-60'
const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 disabled:opacity-60'
const card =
  'rounded-3xl border border-slate-200/80 bg-white p-5 shadow-[0_18px_45px_-30px_rgba(15,42,67,0.35)] sm:p-6'
const cardTitle = 'text-base font-extrabold text-[#102A43] sm:text-lg'

type TokenProvider = () => Promise<string>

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

function readPage(token: TokenProvider, resource: AdminResource, cursor?: string) {
  const params = new URLSearchParams({ resource })
  if (cursor) params.set('cursor', cursor)
  return request<AdminPageData>(token, '?' + params)
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm font-semibold text-slate-700">
      {label}
      {children}
    </label>
  )
}

const STATUS_TONES: Record<string, string> = {
  activo: 'bg-emerald-50 text-emerald-700',
  pendiente: 'bg-amber-50 text-amber-800',
  inactivo: 'bg-slate-100 text-slate-600',
  suspendido: 'bg-red-50 text-red-700',
}

function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONES[status] ?? 'bg-slate-100 text-slate-600'
  return (
    <span
      className={
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold capitalize ring-1 ring-black/5 ' +
        tone
      }
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {status}
    </span>
  )
}

function TeacherStatusActions({
  token,
  row,
  onSaved,
}: {
  token: TokenProvider
  row: AdminRow
  onSaved: () => void
}) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)

  async function run(operation: 'approve-teacher' | 'reject-teacher') {
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation,
        uid: row.id,
      })
      setFeedback({ message: result.message, error: false })
      onSaved()
    } catch (reason) {
      setFeedback({
        message: reason instanceof Error ? reason.message : 'No se pudo completar la acción.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.status !== 'activo' && (
        <button
          type="button"
          disabled={pending}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/60 px-2.5 py-1.5 text-xs font-bold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
          onClick={() => void run('approve-teacher')}
        >
          {row.status === 'pendiente' ? 'Aprobar' : 'Activar'}
        </button>
      )}
      {row.status !== 'inactivo' && (
        <button
          type="button"
          disabled={pending}
          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-60"
          onClick={() => void run('reject-teacher')}
        >
          {row.status === 'pendiente' ? 'Rechazar' : 'Desactivar'}
        </button>
      )}
      {feedback && (
        <span
          role={feedback.error ? 'alert' : 'status'}
          className={
            'text-xs font-semibold ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')
          }
        >
          {feedback.message}
        </span>
      )}
    </div>
  )
}

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="ml-2 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50"
    >
      {copied ? 'Copiado' : 'Copiar'}
    </button>
  )
}

function ReferenceField({
  token,
  resource,
  label,
  name,
}: {
  token: TokenProvider
  resource: AdminResource
  label: string
  name: string
}) {
  const listId = useId()
  const [rows, setRows] = useState<AdminRow[]>([])
  const [cursor, setCursor] = useState<string | null>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  async function loadOptions() {
    setPending(true)
    setError('')
    try {
      const page = await readPage(token, resource, cursor ?? undefined)
      setRows((current) => [...current, ...page.rows])
      setCursor(page.nextCursor)
    } catch {
      setError('No se pudieron cargar las opciones. Puedes ingresar el identificador.')
    } finally {
      setPending(false)
    }
  }
  return (
    <div>
      <Field label={label}>
        <input
          className={field}
          name={name}
          list={listId}
          placeholder="Identificador"
          required
          maxLength={128}
        />
      </Field>
      <datalist id={listId}>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {row.title}
          </option>
        ))}
      </datalist>
      {cursor !== null && (
        <button
          className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#1769AA] hover:underline"
          type="button"
          disabled={pending}
          onClick={() => void loadOptions()}
        >
          {pending ? 'Cargando…' : cursor ? 'Cargar más opciones' : 'Cargar opciones'}
        </button>
      )}
      {error && (
        <p role="status" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}

function AdminForm({
  resource,
  data,
  token,
  onSaved,
}: {
  resource: Exclude<AdminResource, 'users'>
  data: AdminPageData | null
  token: TokenProvider
  onSaved: () => void
}) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)
  const retry = useRef<{ signature: string; id: string } | null>(null)

  const operation = {
    students: 'profile',
    teachers: 'profile',
    courses: 'course',
    enrollments: 'enrollment',
    notifications: 'notification',
    schedules: 'schedule',
    settings: 'settings',
  }[resource]

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values: Record<string, unknown> = Object.fromEntries(new FormData(form))
    if (operation === 'settings') {
      for (const key of ['presentMinutes', 'lateMinutes', 'qrWindowSeconds']) {
        values[key] = Number(values[key])
      }
    }
    if (operation === 'schedule') {
      values.dayOfWeek = Number(values.dayOfWeek)
    }
    const signature = JSON.stringify(values)
    if (retry.current?.signature !== signature) {
      retry.current = { signature, id: crypto.randomUUID() }
    }
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        ...values,
        operation,
        kind: resource,
        requestId: retry.current.id,
      })
      retry.current = null
      if (resource !== 'settings') form.reset()
      setFeedback({ message: result.message, error: false })
      onSaved()
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'No se pudo guardar.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  if (resource === 'settings' && !data) return null
  const settings = data?.settings
  return (
    <form onSubmit={submit} method="post" className={card}>
      <div className="mb-5 border-b border-slate-100 pb-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
          Formulario administrativo
        </p>
        <h2 className={'mt-1 ' + cardTitle}>
          {
            {
              students: 'Guardar perfil de estudiante',
              teachers: 'Guardar perfil docente',
              courses: 'Crear curso',
              enrollments: 'Matricular estudiante',
              notifications: 'Enviar aviso',
              schedules: 'Crear horario',
              settings: 'Ajustes de asistencia',
            }[resource]
          }
        </h2>
      </div>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {(resource === 'teachers' || resource === 'students') && (
          <>
            <ReferenceField
              token={token}
              resource="users"
              label="Cuenta de aplicación"
              name="uid"
            />
            <Field label="Código institucional">
              <input className={field} name="code" required maxLength={40} />
            </Field>
            <Field label={resource === 'teachers' ? 'Departamento' : 'Programa'}>
              {resource === 'teachers' ? (
                <select className={field} name="area" required defaultValue="">
                  <option value="" disabled>
                    Selecciona un departamento
                  </option>
                  {TEACHER_DEPARTMENTS.map((department) => (
                    <option key={department} value={department}>
                      {department}
                    </option>
                  ))}
                </select>
              ) : (
                <input className={field} name="area" required maxLength={120} />
              )}
            </Field>
          </>
        )}
        {resource === 'courses' && (
          <>
            <Field label="Código">
              <input className={field} name="code" required maxLength={40} />
            </Field>
            <Field label="Nombre">
              <input className={field} name="name" required maxLength={160} />
            </Field>
            <Field label="Periodo">
              <input className={field} name="period" required maxLength={20} />
            </Field>
            <Field label="Ciclo">
              <input className={field} name="cycle" maxLength={20} />
            </Field>
            <Field label="Sección">
              <input className={field} name="section" maxLength={20} />
            </Field>
            <Field label="Código de matrícula (opcional)">
              <input
                className={field}
                name="enrollmentCode"
                minLength={6}
                maxLength={8}
                placeholder="Se genera automáticamente"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <ReferenceField token={token} resource="teachers" label="Docente" name="teacherUid" />
          </>
        )}
        {resource === 'enrollments' && (
          <>
            <ReferenceField token={token} resource="courses" label="Curso" name="courseId" />
            <ReferenceField token={token} resource="students" label="Estudiante" name="studentId" />
          </>
        )}
        {resource === 'notifications' && (
          <>
            <ReferenceField token={token} resource="users" label="Destinatario" name="userUid" />
            <Field label="Título">
              <input className={field} name="title" required maxLength={120} />
            </Field>
            <Field label="Mensaje">
              <textarea className={field} name="body" required maxLength={2000} rows={3} />
            </Field>
          </>
        )}
        {resource === 'schedules' && (
          <>
            <ReferenceField token={token} resource="courses" label="Curso" name="courseId" />
            <Field label="Día de la semana (America/Lima)">
              <select className={field} name="dayOfWeek" defaultValue="1" required>
                {LIMA_DAY_NAMES.map((name, index) => (
                  <option key={name} value={index}>
                    {name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Hora de inicio">
              <input className={field} type="time" name="startTime" required />
            </Field>
            <Field label="Hora de fin">
              <input className={field} type="time" name="endTime" required />
            </Field>
            <Field label="Aula">
              <input className={field} name="classroom" required maxLength={120} />
            </Field>
            <Field label="Vigencia desde">
              <input className={field} type="date" name="validFrom" required />
            </Field>
            <Field label="Vigencia hasta (opcional)">
              <input className={field} type="date" name="validTo" />
            </Field>
            <Field label="Estado">
              <select className={field} name="status" defaultValue="activo" required>
                <option value="activo">Activo</option>
                <option value="inactivo">Inactivo</option>
              </select>
            </Field>
          </>
        )}
        {resource === 'settings' && (
          <>
            <Field label="Minutos de presencia">
              <input
                className={field}
                type="number"
                name="presentMinutes"
                min={1}
                max={120}
                required
                defaultValue={settings?.presentMinutes ?? ATTENDANCE_DEFAULTS.presentMinutes}
              />
            </Field>
            <Field label="Minutos de tardanza">
              <input
                className={field}
                type="number"
                name="lateMinutes"
                min={1}
                max={120}
                required
                defaultValue={settings?.lateMinutes ?? ATTENDANCE_DEFAULTS.lateMinutes}
              />
            </Field>
            <Field label="Vigencia del QR en segundos">
              <input
                className={field}
                type="number"
                name="qrWindowSeconds"
                min={1}
                max={120}
                required
                defaultValue={settings?.qrWindowSeconds ?? ATTENDANCE_DEFAULTS.qrLifetimeSeconds}
              />
            </Field>
          </>
        )}
        <div className="sm:col-span-2">
          <button className={button} type="submit">
            {pending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </fieldset>
      {feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={
            'mt-4 text-sm font-semibold ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')
          }
        >
          {feedback.message}
        </p>
      )}
    </form>
  )
}

function RegenerateEnrollmentCodeForm({
  token,
  onSaved,
}: {
  token: TokenProvider
  onSaved: () => void
}) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const courseId = String(new FormData(form).get('courseId') ?? '').trim()
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'regenerate-code',
        courseId,
      })
      form.reset()
      onSaved()
      setFeedback({ message: result.message, error: false })
    } catch (error) {
      setFeedback({
        message: error instanceof Error ? error.message : 'No se pudo regenerar el código.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} method="post" className={card}>
      <div className="mb-5 border-b border-slate-100 pb-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
          Seguridad de matrícula
        </p>
        <h2 className={'mt-1 ' + cardTitle}>Regenerar código de matrícula</h2>
        <p className="mt-1.5 text-sm text-slate-500">
          El código anterior dejará de servir para nuevas matrículas.
        </p>
      </div>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <ReferenceField token={token} resource="courses" label="Curso" name="courseId" />
        <div className="sm:col-span-2">
          <button className={button} type="submit">
            {pending ? 'Regenerando…' : 'Regenerar código'}
          </button>
        </div>
      </fieldset>
      {feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={
            'mt-4 text-sm font-semibold ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')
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
  onDone,
  onCancel,
}: {
  token: TokenProvider
  row: AdminRow
  onDone: (message: string) => void
  onCancel: () => void
}) {
  const schedule = row.schedule
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!schedule) return
    const values: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget))
    setPending(true)
    setError('')
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'update-schedule',
        scheduleId: row.id,
        courseId: schedule.courseId,
        dayOfWeek: Number(values.dayOfWeek),
        startTime: values.startTime,
        endTime: values.endTime,
        classroom: values.classroom,
        validFrom: values.validFrom,
        validTo: values.validTo,
        status: values.status,
      })
      onDone(result.message)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo actualizar el horario.')
    } finally {
      setPending(false)
    }
  }

  if (!schedule) return null
  return (
    <form
      onSubmit={submit}
      method="post"
      className="mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <fieldset disabled={pending} className="contents">
        <Field label="Día de la semana">
          <select className={field} name="dayOfWeek" defaultValue={String(schedule.dayOfWeek)}>
            {LIMA_DAY_NAMES.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Hora de inicio">
          <input
            className={field}
            type="time"
            name="startTime"
            required
            defaultValue={schedule.startTime.slice(0, 5)}
          />
        </Field>
        <Field label="Hora de fin">
          <input
            className={field}
            type="time"
            name="endTime"
            required
            defaultValue={schedule.endTime.slice(0, 5)}
          />
        </Field>
        <Field label="Aula">
          <input
            className={field}
            name="classroom"
            required
            maxLength={120}
            defaultValue={schedule.classroom}
          />
        </Field>
        <Field label="Vigencia desde">
          <input
            className={field}
            type="date"
            name="validFrom"
            required
            defaultValue={schedule.validFrom}
          />
        </Field>
        <Field label="Vigencia hasta">
          <input
            className={field}
            type="date"
            name="validTo"
            defaultValue={schedule.validTo ?? ''}
          />
        </Field>
        <Field label="Estado">
          <select className={field} name="status" defaultValue={row.status ?? 'activo'}>
            <option value="activo">Activo</option>
            <option value="inactivo">Inactivo</option>
          </select>
        </Field>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-2">
          <button className={button} type="submit">
            {pending ? 'Guardando…' : 'Guardar cambios'}
          </button>
          <button type="button" className={secondaryButton} onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-sm font-semibold text-red-700 sm:col-span-2 lg:col-span-4">
          {error}
        </p>
      )}
    </form>
  )
}

function ScheduleRow({
  token,
  row,
  onSaved,
}: {
  token: TokenProvider
  row: AdminRow
  onSaved: () => void
}) {
  const schedule = row.schedule
  const [pending, setPending] = useState(false)
  const [editing, setEditing] = useState(false)
  const [feedback, setFeedback] = useState<{ message: string; error: boolean } | null>(null)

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
    if (!window.confirm('¿Eliminar este horario? Esta acción no se puede deshacer.')) return
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'delete-schedule',
        scheduleId: row.id,
      })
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

  const dayName = schedule
    ? (LIMA_DAY_NAMES[schedule.dayOfWeek] ?? String(schedule.dayOfWeek))
    : 'Día inválido'
  const timeRange = schedule ? schedule.startTime + '–' + schedule.endTime : row.title

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4 transition hover:border-blue-100 hover:bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-bold text-[#102A43]">
            <span className="capitalize">{dayName}</span> · {timeRange}
          </p>
          <p className="mt-1 text-xs text-slate-500">{row.detail}</p>
          <p className="mt-1 font-mono text-[11px] text-slate-400">{row.id}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={row.status === 'activo' ? 'activo' : 'inactivo'} />
          <button
            type="button"
            disabled={pending}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50 disabled:opacity-60"
            onClick={() => setEditing((value) => !value)}
          >
            {editing ? 'Cerrar edición' : 'Editar'}
          </button>
          <button
            type="button"
            disabled={pending}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50 disabled:opacity-60"
            onClick={() => void changeStatus()}
          >
            {row.status === 'activo' ? 'Desactivar' : 'Activar'}
          </button>
          <button
            type="button"
            disabled={pending}
            className="rounded-lg border border-red-200 bg-red-50/50 px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60"
            onClick={() => void remove()}
          >
            Eliminar
          </button>
        </div>
      </div>
      {feedback && (
        <p
          role={feedback.error ? 'alert' : 'status'}
          className={
            'mt-2 text-sm font-semibold ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')
          }
        >
          {feedback.message}
        </p>
      )}
      {editing && (
        <ScheduleEditForm
          token={token}
          row={row}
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

function ScheduleManager({
  token,
  rows,
  onSaved,
}: {
  token: TokenProvider
  rows: AdminRow[]
  onSaved: () => void
}) {
  const groups = new Map<string, AdminRow[]>()
  for (const row of rows) {
    const courseId = row.schedule?.courseId ?? 'Sin curso'
    const current = groups.get(courseId) ?? []
    current.push(row)
    groups.set(courseId, current)
  }
  const sortedGroups = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))

  return (
    <section className={card} aria-label="Horarios">
      <div className="mb-5 flex items-center gap-3 border-b border-slate-100 pb-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-blue-50 text-[#1769AA]">
          <Clock className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 className={cardTitle}>Horarios programados</h2>
          <p className="text-sm text-slate-500">Agrupados por curso y ordenados por día.</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-slate-600">No hay horarios registrados.</p>
      ) : (
        <div className="space-y-5">
          {sortedGroups.map(([courseId, items]) => (
            <div key={courseId}>
              <h3 className="mb-2 text-sm font-extrabold text-[#102A43]">
                Curso: <span className="font-mono">{courseId}</span>
              </h3>
              <div className="space-y-2.5">
                {items.map((row) => (
                  <ScheduleRow key={row.id} token={token} row={row} onSaved={onSaved} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function AdminSection({ resource, token }: { resource: AdminResource; token: TokenProvider }) {
  const [data, setData] = useState<AdminPageData | null>(null)
  const [cursor, setCursor] = useState<string>()
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    void readPage(token, resource, cursor)
      .then((page) => {
        if (current) setData(page)
      })
      .catch((reason: unknown) => {
        if (current)
          setError(
            reason instanceof Error ? reason.message : 'No se pudieron consultar los registros.',
          )
      })
    return () => {
      current = false
    }
  }, [token, resource, cursor, reload])

  function reset() {
    setError('')
    setCursor(undefined)
    setReload((value) => value + 1)
  }

  const sectionMeta = sections[resource]
  return (
    <div className="space-y-6">
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-3xl border border-red-200 bg-red-50/80 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-red-800">No se pudieron cargar los registros</p>
              <p className="mt-1 text-sm text-red-700">{error}</p>
            </div>
          </div>
          <button type="button" className={secondaryButton} onClick={reset}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}
      {!data && !error && (
        <div role="status" className={card}>
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-2xl bg-blue-50 text-[#1769AA]">
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-bold text-[#102A43]">Cargando registros…</p>
              <p className="text-xs text-slate-500">
                Consultando el módulo de {sectionMeta.title.toLowerCase()}.
              </p>
            </div>
          </div>
          <div className="mt-5 space-y-3" aria-hidden="true">
            {[0, 1, 2].map((item) => (
              <div key={item} className="h-12 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        </div>
      )}
      {data && resource === 'schedules' && (
        <ScheduleManager token={token} rows={data.rows} onSaved={reset} />
      )}
      {data && resource !== 'settings' && resource !== 'schedules' && (
        <section className={card} aria-label={sectionMeta.title}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                Listado
              </p>
              <h2 className={'mt-1 ' + cardTitle}>{sectionMeta.title}</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-600">
              {data.rows.length} {data.rows.length === 1 ? 'registro' : 'registros'}
            </span>
          </div>
          {data.rows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-5 py-10 text-center">
              <ClipboardList className="mx-auto size-8 text-slate-300" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-slate-600">
                Esta página no contiene registros.
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Puedes crear el primer registro con el formulario de abajo.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-100">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Registro</th>
                    <th className="px-4 py-3 font-bold">Detalle</th>
                    <th className="px-4 py-3 font-bold">Estado</th>
                    {resource === 'teachers' && <th className="px-4 py-3 font-bold">Acciones</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((row) => (
                    <tr key={row.id} className="align-top transition hover:bg-blue-50/30">
                      <th scope="row" className="px-4 py-4 font-normal">
                        <span className="font-bold text-[#102A43]">{row.title}</span>
                        <span className="mt-1 block break-all font-mono text-[11px] text-slate-400">
                          {row.id}
                        </span>
                        {row.code && (
                          <span className="mt-2 flex flex-wrap items-center gap-1 font-mono text-xs text-slate-700">
                            Código de matrícula:{' '}
                            <strong className="ml-1 text-[#1769AA]">{row.code}</strong>
                            <CopyCodeButton code={row.code} />
                          </span>
                        )}
                      </th>
                      <td className="px-4 py-4 text-slate-600">{row.detail}</td>
                      <td className="px-4 py-4 text-slate-600">
                        <span className="flex flex-wrap items-center gap-1.5">
                          {row.role && (
                            <span className="text-xs font-semibold capitalize">{row.role}</span>
                          )}
                          {row.role && row.status && <span aria-hidden="true">·</span>}
                          {row.status && <StatusBadge status={row.status} />}
                        </span>
                      </td>
                      {resource === 'teachers' && (
                        <td className="px-4 py-4">
                          <TeacherStatusActions token={token} row={row} onSaved={reset} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-2 text-sm font-semibold text-[#1769AA]">
            {cursor && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                onClick={() => {
                  setData(null)
                  reset()
                }}
              >
                Primera página
              </button>
            )}
            {data.nextCursor && (
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-xl bg-[#1769AA] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#125b95]"
                onClick={() => {
                  setError('')
                  setCursor(data.nextCursor!)
                  setData(null)
                }}
              >
                Siguiente página
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}
      {resource !== 'users' && (
        <AdminForm resource={resource} data={data} token={token} onSaved={reset} />
      )}
      {resource === 'courses' && <RegenerateEnrollmentCodeForm token={token} onSaved={reset} />}
    </div>
  )
}

type OverviewResource =
  | 'users'
  | 'teachers'
  | 'students'
  | 'courses'
  | 'enrollments'
  | 'schedules'
  | 'notifications'

/**
 * Tarjetas del resumen general.
 * Cada tarjeta es un acceso directo al módulo correspondiente y muestra cuántos registros
 * se cargaron en la primera página (con "+" cuando existen más páginas).
 */
const OVERVIEW_RESOURCES: Array<{
  key: OverviewResource
  title: string
  caption: string
  icon: typeof Users
  iconClass: string
}> = [
  {
    key: 'users',
    title: 'Cuentas',
    caption: 'Usuarios registrados',
    icon: Users,
    iconClass: 'bg-blue-50 text-[#1769AA]',
  },
  {
    key: 'teachers',
    title: 'Docentes',
    caption: 'Perfiles y aprobaciones',
    icon: Users,
    iconClass: 'bg-indigo-50 text-indigo-600',
  },
  {
    key: 'students',
    title: 'Estudiantes',
    caption: 'Perfiles académicos',
    icon: GraduationCap,
    iconClass: 'bg-sky-50 text-sky-600',
  },
  {
    key: 'courses',
    title: 'Cursos',
    caption: 'Oferta y códigos de matrícula',
    icon: BookOpen,
    iconClass: 'bg-emerald-50 text-emerald-600',
  },
  {
    key: 'enrollments',
    title: 'Matrículas',
    caption: 'Estudiantes por curso',
    icon: ClipboardList,
    iconClass: 'bg-amber-50 text-amber-700',
  },
  {
    key: 'schedules',
    title: 'Horarios',
    caption: 'Días, aulas y vigencias',
    icon: Clock3,
    iconClass: 'bg-purple-50 text-purple-600',
  },
  {
    key: 'notifications',
    title: 'Avisos',
    caption: 'Notificaciones enviadas',
    icon: Bell,
    iconClass: 'bg-rose-50 text-rose-600',
  },
]

const quickActions: Array<{ label: string; target: AdminSectionKey; icon: typeof Users }> = [
  { label: 'Aprobar docentes', target: 'teachers', icon: Users },
  { label: 'Crear curso', target: 'courses', icon: BookOpen },
  { label: 'Matricular estudiante', target: 'enrollments', icon: ClipboardList },
  { label: 'Programar horario', target: 'schedules', icon: Clock3 },
  { label: 'Enviar aviso', target: 'notifications', icon: Bell },
]

/**
 * Portada del panel administrativo.
 * Carga en paralelo la primera página de cada módulo para mostrar un panorama rápido.
 * La información es informativa: al hacer clic en una tarjeta se abre la sección real.
 */
function OverviewSection({
  token,
  adminName,
  onNavigate,
}: {
  token: TokenProvider
  adminName: string
  onNavigate: (section: AdminSectionKey) => void
}) {
  const [counts, setCounts] = useState<Record<
    OverviewResource,
    { count: number; hasMore: boolean }
  > | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setError('')
    setCounts(null)
    void Promise.all(
      OVERVIEW_RESOURCES.map(async (item) => {
        const page = await readPage(token, item.key)
        return [item.key, { count: page.rows.length, hasMore: Boolean(page.nextCursor) }] as const
      }),
    )
      .then((entries) => {
        if (active) {
          setCounts(
            Object.fromEntries(entries) as Record<
              OverviewResource,
              { count: number; hasMore: boolean }
            >,
          )
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(
            reason instanceof Error ? reason.message : 'No se pudo cargar el resumen general.',
          )
        }
      })
    return () => {
      active = false
    }
  }, [token, reload])

  return (
    <div className="space-y-6">
      {/* Bienvenida: refuerza la identidad visual del panel y ofrece accesos rápidos. */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#102A43] via-[#123a5e] to-[#1769AA] p-6 text-white shadow-[0_24px_60px_-28px_rgba(15,42,67,0.75)] sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full border border-white/10 bg-sky-400/10 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 left-1/3 size-64 rounded-full bg-cyan-300/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-100 backdrop-blur">
              <CheckCircle2 className="size-3.5 text-sky-300" aria-hidden="true" />
              Panel administrativo
            </span>
            <h2 className="mt-4 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Hola, {adminName}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100/80">
              Gestiona cuentas, cursos, horarios y matrículas, y supervisa la asistencia QR desde un
              solo lugar.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#102A43] shadow-lg shadow-blue-950/20 transition hover:-translate-y-0.5 hover:bg-blue-50"
            >
              Ver reportes
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('monitor')}
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
            >
              <QrCode className="size-4" aria-hidden="true" />
              Monitor QR
            </button>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-3xl border border-red-200 bg-red-50/80 p-5 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-red-800">No se pudo cargar el resumen</p>
              <p className="mt-1 text-sm text-red-700">{error}</p>
            </div>
          </div>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setReload((value) => value + 1)}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      )}

      {/* Métricas principales: esqueletos mientras llegan los datos, tarjetas al terminar. */}
      {!counts && !error && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {OVERVIEW_RESOURCES.map((item) => (
            <div key={item.key} className="rounded-3xl border border-slate-200/80 bg-white p-5">
              <div className="size-11 animate-pulse rounded-2xl bg-slate-100" />
              <div className="mt-5 h-8 w-16 animate-pulse rounded-lg bg-slate-100" />
              <div className="mt-2 h-4 w-28 animate-pulse rounded bg-slate-100" />
              <div className="mt-1.5 h-3 w-36 animate-pulse rounded bg-slate-50" />
            </div>
          ))}
        </div>
      )}
      {counts && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {OVERVIEW_RESOURCES.map((item) => {
            const Icon = item.icon
            const stat = counts[item.key]
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                className="group rounded-3xl border border-slate-200/80 bg-white p-5 text-left shadow-[0_18px_45px_-32px_rgba(15,42,67,0.4)] transition hover:-translate-y-1 hover:border-blue-200 hover:shadow-[0_24px_50px_-28px_rgba(23,105,170,0.45)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={
                      'grid size-11 shrink-0 place-items-center rounded-2xl ' + item.iconClass
                    }
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="grid size-8 place-items-center rounded-full bg-slate-50 text-slate-400 transition group-hover:bg-[#1769AA] group-hover:text-white">
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-4 text-3xl font-extrabold tracking-tight text-[#102A43]">
                  {stat.count}
                  {stat.hasMore ? '+' : ''}
                </p>
                <p className="mt-1 text-sm font-bold text-slate-700">{item.title}</p>
                <p className="mt-0.5 text-xs text-slate-500">{item.caption}</p>
              </button>
            )
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
        <section className={card} aria-label="Accesos rápidos">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-blue-50 text-[#1769AA]">
              <RefreshCw className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className={cardTitle}>Accesos rápidos</h2>
              <p className="text-xs text-slate-500">Acciones frecuentes de administración.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {quickActions.map((action) => {
              const Icon = action.icon
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={() => onNavigate(action.target)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-bold text-slate-700 transition hover:border-blue-200 hover:bg-blue-50 hover:text-[#1769AA]"
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {action.label}
                </button>
              )
            })}
          </div>
        </section>

        <section className={card} aria-label="Módulos de control">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[#102A43] text-white">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className={cardTitle}>Control en vivo</h2>
              <p className="text-xs text-slate-500">Seguimiento de asistencia y reportes.</p>
            </div>
          </div>
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onNavigate('monitor')}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left transition hover:border-blue-200 hover:bg-blue-50"
            >
              <span>
                <span className="block text-sm font-bold text-[#102A43]">Monitor QR</span>
                <span className="block text-xs text-slate-500">Sesiones activas y códigos.</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-left transition hover:border-blue-200 hover:bg-blue-50"
            >
              <span>
                <span className="block text-sm font-bold text-[#102A43]">
                  Reportes de asistencia
                </span>
                <span className="block text-xs text-slate-500">Exporta y revisa incidencias.</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          </div>
        </section>
      </div>
    </div>
  )
}

export default function AdminPanel({ token }: { token: TokenProvider }) {
  const { profile } = useAuth()
  const [section, setSection] = useState<AdminSectionKey>('overview')
  const activeMeta = adminSections[section]
  const ActiveIcon = activeMeta.icon
  const adminName = profile?.fullName ?? 'Administrador'
  const initials =
    adminName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'AD'

  return (
    <main className="min-h-screen bg-[#EEF3F8] lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      {/* Barra lateral: navegación agrupada, identidad y sesión del administrador. */}
      <aside className="relative overflow-hidden bg-gradient-to-b from-[#081a2c] via-[#102A43] to-[#0b223a] text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 top-24 size-56 rounded-full bg-[#1769AA]/25 blur-3xl"
        />
        <div className="relative flex items-center gap-3 p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#2f8bd4] to-[#1769AA] text-sm font-black shadow-lg shadow-blue-950/40 ring-1 ring-white/20">
            AQ
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight">
              ASISTE <span className="text-sky-300">QR</span>
            </p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-200/65">
              Panel administrativo
            </p>
          </div>
        </div>

        <nav
          aria-label="Administración"
          className="relative flex gap-2 overflow-x-auto px-4 pb-4 lg:min-h-0 lg:flex-1 lg:flex-col lg:gap-5 lg:overflow-y-auto lg:pb-4"
        >
          {navGroups.map((group) => (
            <div key={group.label} className="contents lg:block">
              <p className="hidden px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-200/45 lg:block">
                {group.label}
              </p>
              <div className="flex gap-1.5 lg:flex-col">
                {group.keys.map((key) => {
                  const Icon = adminSections[key].icon
                  const active = section === key
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      className={
                        'group relative flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ' +
                        (active
                          ? 'bg-gradient-to-r from-[#1769AA] to-[#1e7bc4] text-white shadow-lg shadow-blue-950/30'
                          : 'text-blue-100/75 hover:bg-white/10 hover:text-white')
                      }
                      onClick={() => setSection(key)}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="whitespace-nowrap">{adminSections[key].title}</span>
                      {active && (
                        <span
                          aria-hidden="true"
                          className="ml-auto hidden size-1.5 rounded-full bg-sky-300 lg:block"
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="relative hidden p-4 lg:block">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-400/20 text-sm font-black text-sky-200">
                {initials}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold">{adminName}</p>
                <p className="text-[11px] text-blue-200/65">Administrador · UNAMBA</p>
              </div>
            </div>
            <button
              type="button"
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-blue-100 transition hover:bg-white/10"
              onClick={() => void signOutApp()}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Cabecera fija: mantiene visible el módulo actual y el estado de la sesión. */}
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#EEF3F8]/85 px-5 py-4 backdrop-blur-md sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#1769AA] to-[#0f5a94] text-white shadow-lg shadow-blue-900/15">
                <ActiveIcon className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                  <ShieldCheck className="size-3.5" aria-hidden="true" />
                  Administración · UNAMBA
                </p>
                <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight text-[#102A43] sm:text-3xl">
                  {activeMeta.title}
                </h1>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 sm:inline-flex">
                <span className="relative flex size-2" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                Sesión activa
              </span>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50 lg:hidden"
                onClick={() => void signOutApp()}
              >
                <LogOut className="size-4" aria-hidden="true" />
                Salir
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 sm:py-8">
          <p className="mb-6 max-w-3xl text-sm leading-6 text-slate-500">
            {sectionDescriptions[section]}
          </p>
          {section === 'overview' ? (
            <OverviewSection
              token={token}
              adminName={adminName}
              onNavigate={(target) => setSection(target)}
            />
          ) : section === 'reports' ? (
            <AttendanceReportsPanel token={token} administrative />
          ) : section === 'monitor' ? (
            <QrMonitor token={token} />
          ) : (
            <AdminSection key={section} resource={section} token={token} />
          )}
        </div>
      </div>
    </main>
  )
}
