'use client'

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Bell, BookOpen, ClipboardList, GraduationCap, LogOut, Settings, Users } from 'lucide-react'
import { useAuth } from '@/modules/authentication/components/auth-provider'
import { signOutApp } from '@/modules/authentication/services/auth-client'
import { ATTENDANCE_DEFAULTS } from '@/shared/constants/attendance'
import type { AdminPageData, AdminResource, AdminRow } from '../admin-data'
import AttendanceReportsPanel from '@/modules/reports/components/attendance-reports-panel'

const sections = {
  users: { title: 'Cuentas', icon: Users },
  teachers: { title: 'Docentes', icon: Users },
  students: { title: 'Estudiantes', icon: GraduationCap },
  courses: { title: 'Cursos', icon: BookOpen },
  enrollments: { title: 'Matrículas', icon: ClipboardList },
  notifications: { title: 'Avisos', icon: Bell },
  settings: { title: 'Ajustes', icon: Settings },
} satisfies Record<AdminResource, { title: string; icon: typeof Users }>
const adminSections = {
  ...sections,
  reports: { title: 'Reportes de asistencia', icon: ClipboardList },
}
type AdminSectionKey = AdminResource | 'reports'

const field = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-900'
const button =
  'rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95] disabled:opacity-60'
const card = 'rounded-2xl border border-slate-100 bg-white p-5 shadow-sm'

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
      className="ml-2 rounded-lg border border-slate-200 px-2 py-0.5 text-xs font-semibold text-[#1769AA] hover:bg-slate-50"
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
          className="mt-1 text-xs font-semibold text-[#1769AA]"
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
      <h2 className="mb-4 text-lg font-extrabold text-[#102A43]">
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
              <input className={field} name="area" required maxLength={120} />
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
      <h2 className="mb-2 text-lg font-extrabold text-[#102A43]">Regenerar código de matrícula</h2>
      <p className="mb-4 text-sm text-slate-500">
        El código anterior dejará de servir para nuevas matrículas.
      </p>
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

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className={card}>
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            className="mt-2 text-sm font-semibold text-[#1769AA]"
            onClick={reset}
          >
            Reintentar
          </button>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="text-sm text-slate-600">
          Cargando registros…
        </p>
      )}
      {data && resource !== 'settings' && (
        <section className={card} aria-label={sections[resource].title}>
          {data.rows.length === 0 ? (
            <p className="text-sm text-slate-600">Esta página no contiene registros.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="p-2">Registro</th>
                    <th className="p-2">Detalle</th>
                    <th className="p-2">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((row) => (
                    <tr key={row.id} className="border-b border-slate-100">
                      <th scope="row" className="p-2">
                        <span className="text-[#102A43]">{row.title}</span>
                        <span className="block break-all font-mono text-xs font-normal text-slate-500">
                          {row.id}
                        </span>
                        {row.code && (
                          <span className="mt-1 flex flex-wrap items-center font-mono text-xs text-slate-700">
                            Código de matrícula: <strong className="ml-1">{row.code}</strong>
                            <CopyCodeButton code={row.code} />
                          </span>
                        )}
                      </th>
                      <td className="p-2 text-slate-600">{row.detail}</td>
                      <td className="p-2 text-slate-600">
                        {[row.role, row.status].filter(Boolean).join(' · ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-3 flex gap-4 text-sm font-semibold text-[#1769AA]">
            {cursor && (
              <button
                type="button"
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
                onClick={() => {
                  setError('')
                  setCursor(data.nextCursor!)
                  setData(null)
                }}
              >
                Siguiente página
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

export default function AdminPanel({ token }: { token: TokenProvider }) {
  const { profile } = useAuth()
  const [section, setSection] = useState<AdminSectionKey>('users')
  return (
    <main className="min-h-screen bg-[#F3F6F9] lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="flex flex-col gap-5 bg-[#102A43] p-5 text-white">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-[#1769AA] font-black">
            AQ
          </span>
          <span className="text-lg font-extrabold">ASISTE QR</span>
        </div>
        <nav aria-label="Administración" className="flex flex-wrap gap-1 lg:flex-col">
          {(Object.keys(adminSections) as AdminSectionKey[]).map((key) => {
            const Icon = adminSections[key].icon
            return (
              <button
                key={key}
                type="button"
                aria-pressed={section === key}
                className={
                  'flex items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold ' +
                  (section === key ? 'bg-[#1769AA]' : 'text-blue-100 hover:bg-white/10')
                }
                onClick={() => setSection(key)}
              >
                <Icon className="size-4" aria-hidden="true" />
                {adminSections[key].title}
              </button>
            )
          })}
        </nav>
        <button
          className="mt-auto flex items-center gap-2 text-sm font-semibold text-blue-100 hover:underline"
          type="button"
          onClick={() => void signOutApp()}
        >
          <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>
      <div className="mx-auto w-full max-w-6xl p-5 sm:p-8">
        <header className="mb-6">
          <p className="text-sm font-semibold text-[#1769AA]">
            Administración · {profile?.fullName}
          </p>
          <h1 className="mt-1 text-3xl font-extrabold text-[#102A43]">
            {adminSections[section].title}
          </h1>
        </header>
        {section === 'reports' ? (
          <AttendanceReportsPanel token={token} administrative />
        ) : (
          <AdminSection key={section} resource={section} token={token} />
        )}
      </div>
    </main>
  )
}
