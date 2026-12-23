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
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import { TEACHER_DEPARTMENTS, displayTeacherDepartment } from '@/shared/constants/departments'
import type {
  AdminPageData,
  AdminResource,
  AdminRow,
  AdminTickHealth,
} from '@/shared/contracts/admin'
import {
  ScheduleCreateForm,
  ScheduleManager,
} from '@/frontend/modules/admin/components/schedule-manager'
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
const rowActionButton =
  'inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50 disabled:opacity-60'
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
  cerrado: 'bg-slate-100 text-slate-600',
  retirado: 'bg-red-50 text-red-700',
  leído: 'bg-sky-50 text-sky-700',
  leido: 'bg-sky-50 text-sky-700',
}

function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONES[status.toLowerCase()] ?? 'bg-slate-100 text-slate-600'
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

function RowActionButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  return (
    <button type="button" disabled={disabled} className={rowActionButton} onClick={onClick}>
      {children}
    </button>
  )
}

function CourseRegenerateAction({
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

  async function run() {
    setPending(true)
    setFeedback(null)
    try {
      const result = await request<{ message: string }>(token, '', {
        operation: 'regenerate-code',
        courseId: row.id,
      })
      setFeedback({ message: result.message, error: false })
      onSaved()
    } catch (reason) {
      setFeedback({
        message: reason instanceof Error ? reason.message : 'No se pudo regenerar el código.',
        error: true,
      })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        disabled={pending}
        className={rowActionButton}
        title="Genera un código nuevo y deja de aceptar el anterior"
        onClick={() => void run()}
      >
        {pending ? 'Regenerando…' : 'Regenerar código'}
      </button>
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

function CopyValueButton({
  value,
  label,
  children = 'Copiar',
}: {
  value: string
  label: string
  children?: ReactNode
}) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={label}
      title={label}
      className="ml-1.5 inline-flex items-center rounded-lg border border-slate-200 bg-white px-2 py-0.5 align-middle text-[11px] font-semibold text-[#1769AA] transition hover:border-blue-200 hover:bg-blue-50"
    >
      {copied ? 'Copiado' : children}
    </button>
  )
}

function ReferenceField({
  token,
  resource,
  label,
  name,
  defaultValue,
}: {
  token: TokenProvider
  resource: AdminResource
  label: string
  name: string
  defaultValue?: string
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
          defaultValue={defaultValue}
          required
          maxLength={128}
        />
      </Field>
      <datalist id={listId}>
        {rows.map((row) => (
          <option key={row.id} value={row.id}>
            {referenceOptionLabel(resource, row)}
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
  preset,
}: {
  resource: Exclude<AdminResource, 'users' | 'schedules'>
  data: AdminPageData | null
  token: TokenProvider
  onSaved: () => void
  preset?: Record<string, string>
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
              defaultValue={preset?.uid}
            />
            <Field label="Código institucional">
              <input
                className={field}
                name="code"
                required
                maxLength={40}
                defaultValue={preset?.code}
              />
            </Field>
            <Field label={resource === 'teachers' ? 'Departamento' : 'Programa'}>
              {resource === 'teachers' ? (
                <select className={field} name="area" required defaultValue={preset?.area ?? ''}>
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
                <input
                  className={field}
                  name="area"
                  required
                  maxLength={120}
                  defaultValue={preset?.area}
                />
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
            <ReferenceField
              token={token}
              resource="courses"
              label="Curso"
              name="courseId"
              defaultValue={preset?.courseId}
            />
            <ReferenceField
              token={token}
              resource="students"
              label="Estudiante"
              name="studentId"
              defaultValue={preset?.studentId}
            />
          </>
        )}
        {resource === 'notifications' && (
          <>
            <ReferenceField
              token={token}
              resource="users"
              label="Destinatario"
              name="userUid"
              defaultValue={preset?.userUid}
            />
            <Field label="Título">
              <input
                className={field}
                name="title"
                required
                maxLength={120}
                defaultValue={preset?.title}
              />
            </Field>
            <Field label="Mensaje">
              <textarea
                className={field}
                name="body"
                required
                maxLength={2000}
                rows={3}
                defaultValue={preset?.body}
              />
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

type TableResource = Exclude<AdminResource, 'schedules' | 'settings'>

const TABLE_COLUMNS: Record<TableResource, string[]> = {
  users: ['Usuario', 'Correo', 'Rol', 'Estado', 'Acciones'],
  teachers: ['Docente', 'Código', 'Departamento', 'Estado', 'Acciones'],
  students: ['Estudiante', 'Código', 'Programa', 'Estado', 'Acciones'],
  courses: ['Curso', 'Periodo', 'Docente', 'Código de matrícula', 'Estado', 'Acciones'],
  enrollments: ['Estudiante', 'Curso', 'Estado', 'Acciones'],
  notifications: ['Aviso', 'Destinatario', 'Estado', 'Acciones'],
}

function isTableResource(resource: AdminResource): resource is TableResource {
  return resource !== 'schedules' && resource !== 'settings'
}

/** Divide un detalle «parte · parte» sin exponer identificadores técnicos. */
function splitDetail(detail: string) {
  const marker = ' · '
  const index = detail.indexOf(marker)
  if (index === -1) return { primary: detail.trim(), secondary: '' }
  return {
    primary: detail.slice(0, index).trim(),
    secondary: detail.slice(index + marker.length).trim(),
  }
}

function orDash(value: string | undefined | null): string {
  return value && value.trim() ? value : '—'
}

function referenceOptionLabel(resource: AdminResource, row: AdminRow): string {
  const detail = splitDetail(row.detail)
  if (resource === 'teachers') {
    const code = row.teacher?.code || detail.primary
    const department = displayTeacherDepartment(row.teacher?.department) || detail.secondary
    return [row.title, code, department].filter(Boolean).join(' · ')
  }
  if (resource === 'students') {
    const code = row.student?.code || detail.primary
    const program = row.student?.program || detail.secondary
    return [row.title, code, program].filter(Boolean).join(' · ')
  }
  if (resource === 'users') return [row.title, row.detail].filter(Boolean).join(' · ')
  return row.title
}

const NOTIFICATION_RECIPIENT_MARKER = ' · Destinatario: '

function notificationBody(detail: string): string {
  const index = detail.lastIndexOf(NOTIFICATION_RECIPIENT_MARKER)
  return (index === -1 ? detail : detail.slice(0, index)).trim()
}

function notificationRecipientFallback(detail: string): string {
  const index = detail.lastIndexOf(NOTIFICATION_RECIPIENT_MARKER)
  return index === -1 ? '' : detail.slice(index + NOTIFICATION_RECIPIENT_MARKER.length).trim()
}

function StatusCell({ status }: { status?: string }) {
  return (
    <td className="px-4 py-4 align-top">
      {status ? <StatusBadge status={status} /> : <span className="text-slate-400">—</span>}
    </td>
  )
}

function AdminRowCells({
  resource,
  row,
  token,
  onSaved,
  onNavigate,
  onEditProfile,
}: {
  resource: TableResource
  row: AdminRow
  token: TokenProvider
  onSaved: () => void
  onNavigate: (section: AdminSectionKey, preset?: Record<string, string>) => void
  onEditProfile: (row: AdminRow) => void
}) {
  const nameCell = 'px-4 py-4 align-top font-normal'
  const secondaryText = 'mt-0.5 block text-xs font-normal text-slate-500'

  if (resource === 'users') {
    return (
      <>
        <th scope="row" className={nameCell}>
          <span className="font-bold text-[#102A43]">{row.title || 'Sin nombre'}</span>
          <CopyValueButton value={row.id} label="Copiar ID de la cuenta">
            Copiar ID
          </CopyValueButton>
        </th>
        <td className="px-4 py-4 align-top text-slate-600">{orDash(row.detail)}</td>
        <td className="px-4 py-4 align-top">
          {row.role ? (
            <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold capitalize text-slate-700">
              {row.role}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <StatusCell status={row.status} />
        <td className="px-4 py-4 align-top">
          <RowActionButton onClick={() => onNavigate('notifications', { userUid: row.id })}>
            Enviar aviso
          </RowActionButton>
        </td>
      </>
    )
  }

  if (resource === 'teachers') {
    const teacher = row.teacher
    const detail = splitDetail(row.detail)
    return (
      <>
        <th scope="row" className={nameCell}>
          <span className="block font-bold text-[#102A43]">
            {teacher?.fullName || row.title || 'Docente'}
          </span>
          {teacher?.email && <span className={secondaryText}>{teacher.email}</span>}
          <CopyValueButton value={row.id} label="Copiar ID del docente">
            Copiar ID
          </CopyValueButton>
        </th>
        <td className="px-4 py-4 align-top font-mono text-xs text-slate-600">
          {orDash(teacher?.code || detail.primary)}
        </td>
        <td className="px-4 py-4 align-top text-slate-600">
          {orDash(displayTeacherDepartment(teacher?.department) || detail.secondary)}
        </td>
        <StatusCell status={row.status ?? teacher?.status} />
        <td className="px-4 py-4 align-top">
          <div className="flex flex-wrap items-start gap-1.5">
            <RowActionButton onClick={() => onEditProfile(row)}>Editar</RowActionButton>
            <TeacherStatusActions token={token} row={row} onSaved={onSaved} />
          </div>
        </td>
      </>
    )
  }

  if (resource === 'students') {
    const student = row.student
    const detail = splitDetail(row.detail)
    return (
      <>
        <th scope="row" className={nameCell}>
          <span className="block font-bold text-[#102A43]">
            {student?.fullName || row.title || 'Estudiante'}
          </span>
          {student?.email && <span className={secondaryText}>{student.email}</span>}
          <CopyValueButton value={row.id} label="Copiar ID del estudiante">
            Copiar ID
          </CopyValueButton>
        </th>
        <td className="px-4 py-4 align-top font-mono text-xs text-slate-600">
          {orDash(student?.code || detail.primary)}
        </td>
        <td className="px-4 py-4 align-top text-slate-600">
          {orDash(student?.program || detail.secondary)}
        </td>
        <StatusCell status={row.status ?? student?.status} />
        <td className="px-4 py-4 align-top">
          <div className="flex flex-wrap items-center gap-1.5">
            <RowActionButton onClick={() => onEditProfile(row)}>Editar</RowActionButton>
            <RowActionButton onClick={() => onNavigate('enrollments', { studentId: row.id })}>
              Matricular
            </RowActionButton>
          </div>
        </td>
      </>
    )
  }

  if (resource === 'courses') {
    const course = row.course
    const detail = splitDetail(row.detail)
    const teacherDetail = /^Docente:\s*(.*)$/.exec(detail.secondary)
    const teacherName = course?.teacherName || teacherDetail?.[1] || ''
    const courseTitle = course ? `${course.code} · ${course.name}` : row.title
    return (
      <>
        <th scope="row" className={nameCell}>
          <span className="font-bold text-[#102A43]">{courseTitle || 'Curso'}</span>
          <CopyValueButton value={row.id} label="Copiar ID del curso">
            Copiar ID
          </CopyValueButton>
        </th>
        <td className="px-4 py-4 align-top text-slate-600">{orDash(detail.primary)}</td>
        <td className="px-4 py-4 align-top text-slate-600">{orDash(teacherName)}</td>
        <td className="px-4 py-4 align-top">
          {row.code ? (
            <span className="inline-flex flex-wrap items-center font-mono text-xs font-bold text-[#1769AA]">
              {row.code}
              <CopyValueButton value={row.code} label="Copiar código de matrícula" />
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          )}
        </td>
        <StatusCell status={row.status} />
        <td className="px-4 py-4 align-top">
          <CourseRegenerateAction token={token} row={row} onSaved={onSaved} />
        </td>
      </>
    )
  }

  if (resource === 'enrollments') {
    const student = row.student
    const course = row.course
    const studentFallback = row.title.replace(/^Estudiante:\s*/, '')
    const courseFallback = row.detail.replace(/^Curso:\s*/, '')
    const studentId = student?.id || studentFallback.trim()
    const courseTitle = course ? `${course.code} · ${course.name}` : courseFallback
    return (
      <>
        <th scope="row" className={nameCell}>
          <span className="block font-bold text-[#102A43]">
            {orDash(student?.fullName || studentFallback)}
          </span>
          {student?.code && (
            <span className="mt-0.5 block font-mono text-xs font-normal text-slate-500">
              {student.code}
            </span>
          )}
          {student?.program && <span className={secondaryText}>{student.program}</span>}
        </th>
        <td className="px-4 py-4 align-top text-slate-600">
          <span className="block font-semibold text-slate-700">{orDash(courseTitle)}</span>
          {course?.teacherName && (
            <span className={secondaryText}>Docente: {course.teacherName}</span>
          )}
        </td>
        <StatusCell status={row.status} />
        <td className="px-4 py-4 align-top">
          <RowActionButton
            disabled={!studentId}
            onClick={() => onNavigate('notifications', { userUid: studentId })}
          >
            Enviar aviso
          </RowActionButton>
        </td>
      </>
    )
  }

  const recipient = row.recipient
  const body = notificationBody(row.detail)
  const recipientId = recipient?.id || notificationRecipientFallback(row.detail)
  const recipientName = recipient?.fullName || notificationRecipientFallback(row.detail)
  return (
    <>
      <th scope="row" className={nameCell}>
        <span className="block font-bold text-[#102A43]">{row.title || 'Aviso'}</span>
        {body && <span className={secondaryText + ' whitespace-pre-line'}>{body}</span>}
      </th>
      <td className="px-4 py-4 align-top text-slate-600">
        <span className="block font-semibold text-slate-700">{orDash(recipientName)}</span>
        {recipient?.email && <span className={secondaryText}>{recipient.email}</span>}
        {recipient?.role && (
          <span className={'mt-0.5 block text-xs font-normal capitalize text-slate-500'}>
            {recipient.role}
          </span>
        )}
      </td>
      <StatusCell status={row.status} />
      <td className="px-4 py-4 align-top">
        <RowActionButton
          disabled={!recipientId}
          onClick={() => onNavigate('notifications', { userUid: recipientId })}
        >
          Enviar aviso
        </RowActionButton>
      </td>
    </>
  )
}

function AdminSection({
  resource,
  token,
  onNavigate,
  preset,
}: {
  resource: AdminResource
  token: TokenProvider
  onNavigate: (section: AdminSectionKey, preset?: Record<string, string>) => void
  preset?: Record<string, string>
}) {
  const [data, setData] = useState<AdminPageData | null>(null)
  const [cursor, setCursor] = useState<string>()
  const [reload, setReload] = useState(0)
  const [error, setError] = useState('')
  const [formState, setFormState] = useState<{
    nonce: number
    preset?: Record<string, string>
  }>({ nonce: 0, preset })
  const formRef = useRef<HTMLDivElement>(null)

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

  function editProfile(row: AdminRow) {
    const detail = splitDetail(row.detail)
    let fields: Record<string, string>
    if (resource === 'teachers') {
      const department = displayTeacherDepartment(row.teacher?.department) || detail.secondary
      fields = {
        uid: row.id,
        code: row.teacher?.code || detail.primary,
        area: (TEACHER_DEPARTMENTS as readonly string[]).includes(department) ? department : '',
      }
    } else {
      fields = {
        uid: row.id,
        code: row.student?.code || detail.primary,
        area: row.student?.program || detail.secondary,
      }
    }
    setFormState((current) => ({ nonce: current.nonce + 1, preset: fields }))
    window.requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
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
        <ScheduleManager
          token={token}
          rows={data.rows}
          cursor={cursor}
          nextCursor={data.nextCursor}
          onNavigate={(nextCursor) => {
            setError('')
            setCursor(nextCursor)
            setData(null)
          }}
          onSaved={reset}
        />
      )}
      {data && isTableResource(resource) && (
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
                <caption className="sr-only">Listado de {sectionMeta.title.toLowerCase()}</caption>
                <thead className="bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    {TABLE_COLUMNS[resource].map((label) => (
                      <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-bold">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.rows.map((row) => (
                    <tr key={row.id} className="align-top transition hover:bg-blue-50/30">
                      <AdminRowCells
                        resource={resource}
                        row={row}
                        token={token}
                        onSaved={reset}
                        onNavigate={onNavigate}
                        onEditProfile={editProfile}
                      />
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
      {resource === 'schedules' ? (
        <ScheduleCreateForm token={token} onSaved={reset} />
      ) : resource !== 'users' ? (
        <div ref={formRef}>
          <AdminForm
            key={formState.nonce}
            resource={resource}
            data={data}
            token={token}
            onSaved={reset}
            preset={formState.preset}
          />
        </div>
      ) : null}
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
 * Cada tarjeta es un acceso directo al módulo correspondiente y muestra el total
 * de registros del recurso (con "+" si se superó el límite de páginas contadas).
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

const MAX_OVERVIEW_PAGES = 50

/** Recorre las páginas del recurso para mostrar un conteo real en la portada. */
async function countOverviewResource(token: TokenProvider, resource: OverviewResource) {
  let count = 0
  let cursor: string | undefined
  for (let pageIndex = 0; pageIndex < MAX_OVERVIEW_PAGES; pageIndex += 1) {
    const page = await readPage(token, resource, cursor)
    count += page.rows.length
    if (!page.nextCursor) return { count, hasMore: false }
    cursor = page.nextCursor
  }
  return { count, hasMore: true }
}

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
  const [tickHealth, setTickHealth] = useState<AdminTickHealth | null | undefined>(undefined)

  useEffect(() => {
    let active = true
    setError('')
    setCounts(null)
    setTickHealth(undefined)
    void Promise.all([
      Promise.all(
        OVERVIEW_RESOURCES.map(async (item) => {
          const result = await countOverviewResource(token, item.key)
          return [item.key, result] as const
        }),
      ),
      readPage(token, 'settings')
        .then((page) => page.tickHealth ?? null)
        .catch(() => null),
    ])
      .then(([entries, tick]) => {
        if (!active) return
        setCounts(
          Object.fromEntries(entries) as Record<
            OverviewResource,
            { count: number; hasMore: boolean }
          >,
        )
        setTickHealth(tick)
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

  function reset() {
    setError('')
    setReload((value) => value + 1)
  }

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

      {/* Salud del tick programado: ahora se lee por el panel admin, sin invocar el cron interno. */}
      {tickHealth !== undefined &&
        (tickHealth === null || tickHealth.stale ? (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-3xl border border-amber-300 bg-amber-50/80 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold text-amber-800">
                  {tickHealth === null
                    ? 'Tick programado sin ejecuciones registradas'
                    : 'Tick programado con más de 26 horas de atraso'}
                </p>
                <p className="mt-1 text-sm text-amber-700">
                  {tickHealth === null
                    ? 'Aún no hay una ejecución registrada del tick de asistencia.'
                    : `Última ejecución: ${new Date(tickHealth.lastTickAt).toLocaleString('es-PE', { timeZone: 'America/Lima' })}.`}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div
            role="status"
            className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3 text-xs font-semibold text-emerald-800 sm:flex-row sm:items-center sm:justify-between"
          >
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
              Tick programado al día
            </span>
            <span className="text-emerald-700">
              Última ejecución:{' '}
              {new Date(tickHealth.lastTickAt).toLocaleString('es-PE', {
                timeZone: 'America/Lima',
              })}{' '}
              · {tickHealth.runs} {tickHealth.runs === 1 ? 'ejecución' : 'ejecuciones'}
            </span>
          </div>
        ))}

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
  const [navigation, setNavigation] = useState<{
    seq: number
    preset?: Record<string, string>
  }>({ seq: 0 })
  const activeMeta = adminSections[section]

  function navigate(target: AdminSectionKey, preset?: Record<string, string>) {
    setSection(target)
    setNavigation((current) => ({ seq: current.seq + 1, preset }))
  }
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
                      onClick={() => navigate(key)}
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
              onNavigate={(target) => navigate(target)}
            />
          ) : section === 'reports' ? (
            <AttendanceReportsPanel token={token} administrative />
          ) : section === 'monitor' ? (
            <QrMonitor token={token} />
          ) : (
            <AdminSection
              key={`${section}-${navigation.seq}`}
              resource={section}
              token={token}
              preset={navigation.preset}
              onNavigate={navigate}
            />
          )}
        </div>
      </div>
    </main>
  )
}
