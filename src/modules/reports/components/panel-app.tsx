'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  Download,
  GraduationCap,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  ScanLine,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react'
import type { DashboardData } from '../dashboard-data'
import type { ComponentProps } from 'react'
import AttendanceCorrection from '@/modules/attendance/components/attendance-correction'
import AutomationRecovery from '@/modules/sessions/components/automation-recovery'
import CalendarForm from '@/modules/admin/components/calendar-form'
import QrConsole from '@/modules/qr/components/qr-console'
import SettingsForm from '@/modules/admin/components/settings-form'

type PanelOperations = {
  logout: () => void | Promise<void>
  registerAttendance: (token: string) => Promise<{ ok: boolean; message: string }>
  correctAttendance: ComponentProps<typeof AttendanceCorrection>['correctAttendance']
  runAutomation: ComponentProps<typeof AutomationRecovery>['run']
  updateAttendanceSettings: ComponentProps<typeof SettingsForm>['updateAttendanceSettings']
  createCalendarException: ComponentProps<typeof CalendarForm>['createCalendarException']
  qr: ComponentProps<typeof QrConsole>['operations']
}
type Role = DashboardData['user']['role']

type MenuItem = {
  id: string
  label: string
  icon: typeof LayoutDashboard
}

const menus: Record<Role, MenuItem[]> = {
  administrador: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'usuarios', label: 'Usuarios', icon: Users },
    { id: 'cursos', label: 'Cursos', icon: BookOpen },
    { id: 'horarios', label: 'Horarios', icon: CalendarDays },
    { id: 'sesiones', label: 'Sesiones', icon: Clock3 },
    { id: 'qr', label: 'Códigos QR', icon: QrCode },
    { id: 'asistencias', label: 'Asistencias', icon: ClipboardCheck },
    { id: 'eventos', label: 'Eventos', icon: GraduationCap },
    { id: 'reportes', label: 'Reportes', icon: Activity },
    { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
    { id: 'automatizaciones', label: 'Automatizaciones', icon: Sparkles },
    { id: 'auditoria', label: 'Auditoría', icon: ShieldCheck },
    { id: 'configuracion', label: 'Configuración', icon: Settings },
  ],
  docente: [
    { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
    { id: 'cursos', label: 'Mis cursos', icon: BookOpen },
    { id: 'horarios', label: 'Horarios', icon: CalendarDays },
    { id: 'sesiones', label: 'Sesiones', icon: Clock3 },
    { id: 'qr', label: 'Proyectar QR', icon: QrCode },
    { id: 'asistencias', label: 'Asistencias', icon: ClipboardCheck },
    { id: 'reportes', label: 'Reportes', icon: Activity },
    { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
  ],
  estudiante: [
    { id: 'dashboard', label: 'Inicio', icon: LayoutDashboard },
    { id: 'scanner', label: 'Escanear QR', icon: ScanLine },
    { id: 'cursos', label: 'Mis cursos', icon: BookOpen },
    { id: 'asistencias', label: 'Mi asistencia', icon: ClipboardCheck },
    { id: 'historial', label: 'Historial', icon: History },
    { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
    { id: 'perfil', label: 'Mi perfil', icon: Settings },
  ],
}

const titles: Record<string, [string, string]> = {
  dashboard: ['Panel general', 'Resumen actualizado del sistema académico'],
  usuarios: ['Usuarios', 'Cuentas y permisos de la plataforma'],
  cursos: ['Cursos', 'Oferta académica y asignaciones'],
  horarios: ['Horarios', 'Programación y automatización de clases'],
  sesiones: ['Sesiones', 'Seguimiento de sesiones académicas'],
  qr: ['Código QR dinámico', 'Proyección y control en tiempo real'],
  asistencias: ['Asistencias', 'Registros reales y estados calculados'],
  eventos: ['Eventos universitarios', 'Aforo, participantes y control de ingreso'],
  reportes: ['Reportes', 'Indicadores exportables de asistencia'],
  notificaciones: ['Notificaciones', 'Alertas y comunicaciones del sistema'],
  automatizaciones: ['Automatizaciones', 'Procesos programados del servidor'],
  auditoria: ['Auditoría', 'Trazabilidad de acciones críticas'],
  configuracion: ['Configuración', 'Parámetros generales del sistema'],
  scanner: ['Escanear código QR', 'Usa la cámara de tu dispositivo'],
  historial: ['Historial personal', 'Tus registros de asistencia'],
  perfil: ['Mi perfil', 'Información de tu cuenta institucional'],
}

const formatDate = (value: string, includeTime = false) => {
  if (!value) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(value))
}

function Countdown({ until, prefix = 'Cierra en' }: { until: string; prefix?: string }) {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  if (!until) return <span>Horario no disponible</span>
  const remaining = Math.max(0, new Date(until).getTime() - now)
  const minutes = Math.floor(remaining / 60_000)
  const seconds = Math.floor((remaining % 60_000) / 1000)
  return (
    <span>
      {remaining
        ? `${prefix} ${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
        : 'Registro cerrado'}
    </span>
  )
}

const roleLabel: Record<Role, string> = {
  administrador: 'Administrador general',
  docente: 'Docente',
  estudiante: 'Estudiante',
}

function StatusPill({ value }: { value: string }) {
  const tone =
    value === 'presente' || value === 'activo' || value === 'activa' || value === 'completada'
      ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/15'
      : value === 'tardanza' || value === 'programada' || value === 'programado'
        ? 'bg-amber-50 text-amber-700 ring-amber-600/15'
        : value === 'ausente' ||
            value === 'cancelado' ||
            value === 'cancelada' ||
            value === 'suspendida' ||
            value === 'error'
          ? 'bg-red-50 text-red-700 ring-red-600/15'
          : 'bg-slate-100 text-slate-600 ring-slate-500/15'
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold capitalize ring-1 ${tone}`}
    >
      {value}
    </span>
  )
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="grid min-h-48 place-items-center rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
      <div>
        <ClipboardCheck className="mx-auto mb-3 size-9 text-slate-300" />
        <p className="font-semibold text-slate-600">Aún no hay {label}</p>
        <p className="mt-1 text-sm text-slate-400">
          Los datos aparecerán cuando se registren en el sistema.
        </p>
      </div>
    </div>
  )
}

type BarcodeDetectorLike = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>
}
type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike

function Scanner({ registerAttendance }: Pick<PanelOperations, 'registerAttendance'>) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const lastTokenRef = useRef('')
  const [manual, setManual] = useState('')
  const [scanning, setScanning] = useState(false)
  const [decoderReady, setDecoderReady] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null)

  const stop = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setScanning(false)
  }

  useEffect(() => () => stop(), [])

  const submitToken = async (token: string) => {
    if (!token.trim()) return
    setResult(null)
    const body = await registerAttendance(token.trim())
    setResult(body)
    if (body.ok) stop()
  }

  const start = async () => {
    setResult(null)
    lastTokenRef.current = ''
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      setScanning(true)
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
    } catch {
      setResult({
        ok: false,
        message: 'No fue posible acceder a la cámara. Verifica los permisos.',
      })
    }
  }

  useEffect(() => {
    if (!scanning) {
      setDecoderReady(false)
      return
    }

    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector
    if (!Detector) {
      setDecoderReady(false)
      setResult({
        ok: false,
        message:
          'Este navegador no soporta lectura automática de QR. Usa el ingreso manual del token.',
      })
      return
    }

    setDecoderReady(true)
    let cancelled = false
    const detector = new Detector({ formats: ['qr_code'] })

    const tick = async () => {
      if (cancelled) return
      const video = videoRef.current
      if (!video || video.readyState < 2) return
      try {
        const codes = await detector.detect(video)
        const raw = codes[0]?.rawValue?.trim()
        if (raw && raw !== lastTokenRef.current) {
          lastTokenRef.current = raw
          await submitToken(raw)
        }
      } catch {
        // The frame is not ready yet; retry on the next interval.
      }
    }

    const timer = window.setInterval(tick, 800)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [scanning])

  return (
    <div className="mx-auto max-w-2xl">
      <div className="overflow-hidden rounded-3xl bg-[#102A43] p-3 shadow-xl shadow-slate-900/10">
        <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-slate-950">
          <video ref={videoRef} muted playsInline className="size-full object-cover" />
          {!scanning && (
            <div className="absolute inset-0 grid place-items-center text-center text-white">
              <div>
                <ScanLine className="mx-auto mb-4 size-14 text-blue-300" />
                <p className="text-lg font-bold">Cámara lista para escanear</p>
                <p className="mt-2 text-sm text-slate-300">
                  El token se valida exclusivamente en el servidor.
                </p>
              </div>
            </div>
          )}
          <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-blue-300/80" />
        </div>
      </div>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={scanning ? stop : start}
          className="h-12 flex-1 rounded-xl bg-[#1769AA] px-5 text-sm font-bold text-white hover:bg-[#125b95]"
        >
          {scanning ? 'Detener cámara' : 'Activar cámara'}
        </button>
        <input
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          placeholder="Token QR para ingreso manual"
          className="h-12 flex-[1.5] rounded-xl border border-slate-200 bg-white px-4 text-sm outline-none focus:border-[#1769AA]"
        />
        <button
          type="button"
          onClick={() => submitToken(manual)}
          className="h-12 rounded-xl border border-[#1769AA] px-5 text-sm font-bold text-[#1769AA] hover:bg-blue-50"
        >
          Validar
        </button>
      </div>
      {result && (
        <p
          className={`mt-4 rounded-xl border px-4 py-3 text-sm font-semibold ${
            result.ok
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {result.message}
        </p>
      )}
      <p className="mt-4 text-center text-xs leading-5 text-slate-400">
        {scanning && decoderReady
          ? 'Leyendo el QR de la cámara… mantén el código dentro del recuadro.'
          : 'La lectura automática usa BarcodeDetector (Chrome/Edge). El ingreso manual permite validar el token en cualquier navegador.'}
      </p>
    </div>
  )
}

export default function PanelApp({
  data,
  operations,
}: {
  data: DashboardData
  operations: PanelOperations
}) {
  const [view, setView] = useState('dashboard')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [query, setQuery] = useState('')
  const menu = menus[data.user.role]
  const [title, subtitle] = titles[view] || [view, 'Módulo del sistema']

  const filteredAttendance = useMemo(
    () =>
      data.attendance.filter((item) =>
        `${item.student} ${item.course} ${item.status}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [data.attendance, query],
  )

  const changeView = (id: string) => {
    setView(id)
    setMobileOpen(false)
    setQuery('')
  }

  const exportCsv = () => {
    const rows = [
      ['Estudiante', 'Curso', 'Sesión', 'Estado', 'Fecha', 'Validación'],
      ...filteredAttendance.map((item) => [
        item.student,
        item.course,
        item.session,
        item.status,
        formatDate(item.date, true),
        item.validationId,
      ]),
    ]
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(';'))
      .join('\r\n')
    // BOM + `;` separator: Excel (es-PE) opens accents and columns correctly.
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    link.download = 'reporte-asiste-qr.csv'
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const stats = [
    {
      label: data.user.role === 'estudiante' ? 'Cursos matriculados' : 'Estudiantes',
      value: data.user.role === 'estudiante' ? data.totals.enrollments : data.totals.students,
      icon: Users,
      tone: 'bg-blue-50 text-[#1769AA]',
    },
    {
      label: 'Cursos',
      value: data.totals.courses,
      icon: BookOpen,
      tone: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Sesiones activas',
      value: data.totals.activeSessions,
      icon: Clock3,
      tone: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Asistencia',
      value: `${data.totals.percentage}%`,
      icon: ClipboardCheck,
      tone: 'bg-emerald-50 text-emerald-600',
    },
  ]
  const maxChart = Math.max(...data.chart.map((item) => item.value), 1)

  return (
    <div className="min-h-screen bg-[#F3F6F9] text-[#102A43]">
      {mobileOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-[#102A43] text-white transition-transform lg:translate-x-0 print:hidden ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-20 items-center justify-between border-b border-white/10 px-6">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-xl bg-[#1769AA] text-sm font-black">
              AQ
            </div>
            <div>
              <p className="text-lg font-extrabold tracking-tight">
                ASISTE <span className="text-blue-300">QR</span>
              </p>
              <p className="text-[10px] uppercase tracking-[0.16em] text-blue-200/60">UNAMBA</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="p-2 lg:hidden"
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-3 py-5">
          <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-200/45">
            Navegación
          </p>
          <div className="space-y-1">
            {menu.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => changeView(item.id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${
                    view === item.id
                      ? 'bg-[#1769AA] text-white shadow-md'
                      : 'text-blue-100/70 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  <Icon className="size-4.5" aria-hidden="true" />
                  {item.label}
                </button>
              )
            })}
          </div>
        </nav>
        <div className="border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/6 p-3">
            <div className="grid size-9 place-items-center rounded-full bg-blue-300 font-bold text-[#102A43]">
              {data.user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">{data.user.name}</p>
              <p className="truncate text-xs text-blue-200/60">{roleLabel[data.user.role]}</p>
            </div>
            <ChevronDown className="size-4 text-blue-200/50" />
          </div>
          <form action={operations.logout}>
            <button
              type="submit"
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-blue-100/70 hover:bg-white/8 hover:text-white"
            >
              <LogOut className="size-4" /> Cerrar sesión
            </button>
          </form>
        </div>
      </aside>

      <div className="lg:pl-72 print:pl-0">
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white/90 px-4 backdrop-blur md:px-8 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
              aria-label="Abrir menú"
            >
              <Menu className="size-5" />
            </button>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight md:text-xl">{title}</h1>
              <p className="hidden text-sm text-slate-400 sm:block">{subtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative hidden md:block">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar en el módulo"
                className="h-10 w-56 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm outline-none focus:border-[#1769AA]"
              />
            </div>
            <button
              type="button"
              onClick={() => changeView('notificaciones')}
              className="relative rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:bg-slate-50"
              aria-label="Ver notificaciones"
            >
              <Bell className="size-5" />
              {data.notifications.some((item) => !item.read) && (
                <span className="absolute right-2 top-2 size-2 rounded-full bg-red-500 ring-2 ring-white" />
              )}
            </button>
          </div>
        </header>

        <main className="p-4 md:p-8 print:p-0">
          {view === 'dashboard' && (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#102A43] to-[#1769AA] p-6 text-white shadow-lg shadow-blue-950/10 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-semibold text-blue-200">
                    Buen día, {data.user.name.split(' ')[0]}
                  </p>
                  <h2 className="mt-1 text-2xl font-extrabold">
                    Tu operación académica está al día
                  </h2>
                  <p className="mt-2 text-sm text-blue-100/70">
                    Los indicadores se calculan con registros persistentes del sistema.
                  </p>
                </div>
                {data.user.role === 'estudiante' ? (
                  <button
                    type="button"
                    onClick={() => changeView('scanner')}
                    className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#1769AA] shadow-md hover:bg-blue-50"
                  >
                    Escanear asistencia
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => changeView('qr')}
                    className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#1769AA] shadow-md hover:bg-blue-50"
                  >
                    Ver sesión activa
                  </button>
                )}
              </div>
              <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {stats.map((stat) => {
                  const Icon = stat.icon
                  return (
                    <article
                      key={stat.label}
                      className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-sm font-medium text-slate-400">{stat.label}</p>
                          <p className="mt-2 text-3xl font-extrabold tracking-tight">
                            {stat.value}
                          </p>
                        </div>
                        <div className={`rounded-xl p-3 ${stat.tone}`}>
                          <Icon className="size-5" />
                        </div>
                      </div>
                    </article>
                  )
                })}
              </section>
              <section className="grid gap-6 xl:grid-cols-[1.45fr_0.75fr]">
                <article className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                  <div className="mb-6 flex items-center justify-between">
                    <div>
                      <h3 className="font-extrabold">Actividad de asistencia</h3>
                      <p className="text-sm text-slate-400">Registros agrupados por día</p>
                    </div>
                    <StatusPill value="datos reales" />
                  </div>
                  {data.chart.length ? (
                    <div className="flex h-52 items-end gap-4">
                      {data.chart.map((item) => (
                        <div
                          key={item.label}
                          className="flex h-full flex-1 flex-col justify-end gap-2 text-center"
                        >
                          <span className="text-xs font-bold text-slate-500">{item.value}</span>
                          <div
                            className="mx-auto w-full max-w-14 rounded-t-lg bg-gradient-to-t from-[#1769AA] to-[#54a5e5]"
                            style={{ height: `${Math.max(8, (item.value / maxChart) * 150)}px` }}
                          />
                          <span className="text-xs capitalize text-slate-400">{item.label}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <EmptyState label="registros de asistencia" />
                  )}
                </article>
                <article className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                  <h3 className="font-extrabold">Distribución</h3>
                  <p className="mb-6 text-sm text-slate-400">Estados acumulados</p>
                  <div className="space-y-5">
                    {[
                      ['Presentes', data.totals.present, 'bg-emerald-500'],
                      ['Tardanzas', data.totals.late, 'bg-amber-400'],
                      ['Ausentes', data.totals.absent, 'bg-red-500'],
                    ].map(([label, value, color]) => {
                      const numeric = Number(value)
                      const total = Math.max(
                        data.totals.present + data.totals.late + data.totals.absent,
                        1,
                      )
                      return (
                        <div key={String(label)}>
                          <div className="mb-2 flex justify-between text-sm">
                            <span className="font-semibold text-slate-600">{label}</span>
                            <span className="font-extrabold">{numeric}</span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full ${color}`}
                              style={{ width: `${(numeric / total) * 100}%` }}
                            />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </article>
              </section>
            </div>
          )}

          {view === 'scanner' && <Scanner registerAttendance={operations.registerAttendance} />}

          {view === 'cursos' &&
            (data.courses.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {data.courses
                  .filter((item) =>
                    `${item.name} ${item.code}`.toLowerCase().includes(query.toLowerCase()),
                  )
                  .map((course) => (
                    <article
                      key={course.id}
                      className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                    >
                      <div className="mb-4 flex items-start justify-between">
                        <div className="rounded-xl bg-blue-50 p-3 text-[#1769AA]">
                          <BookOpen className="size-5" />
                        </div>
                        <StatusPill value={course.status} />
                      </div>
                      <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#1769AA]">
                        {course.code}
                      </p>
                      <h3 className="mt-2 text-lg font-extrabold">{course.name}</h3>
                      <p className="mt-3 text-sm text-slate-500">{course.teacher}</p>
                      <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-400">
                        <span>
                          Ciclo {course.cycle} · Sección {course.section}
                        </span>
                        <span>{course.period}</span>
                      </div>
                    </article>
                  ))}
              </div>
            ) : (
              <EmptyState label="cursos" />
            ))}

          {view === 'horarios' &&
            (data.schedules.length ? (
              <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
                <div className="grid grid-cols-[1.3fr_.7fr_1fr_.6fr_.6fr] gap-4 border-b border-slate-100 bg-slate-50 px-5 py-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                  <span>Curso</span>
                  <span>Día</span>
                  <span>Horario</span>
                  <span>Aula</span>
                  <span>Motor</span>
                </div>
                {data.schedules.map((item) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-[1.3fr_.7fr_1fr_.6fr_.6fr] gap-4 border-b border-slate-50 px-5 py-4 text-sm last:border-0"
                  >
                    <span className="font-bold">{item.course}</span>
                    <span className="capitalize text-slate-500">{item.day}</span>
                    <span>{item.time}</span>
                    <span>{item.classroom}</span>
                    <span
                      className={item.automatic ? 'font-bold text-emerald-600' : 'text-slate-400'}
                    >
                      {item.automatic ? 'Activo' : 'Manual'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState label="horarios" />
            ))}

          {view === 'sesiones' &&
            (data.sessions.length ? (
              <div className="grid gap-4">
                {data.sessions.map((session) => (
                  <article
                    key={session.id}
                    className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                  >
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div className="flex items-center gap-4">
                        <div className="rounded-xl bg-blue-50 p-3 text-[#1769AA]">
                          <Clock3 className="size-5" />
                        </div>
                        <div>
                          <h3 className="font-extrabold">{session.title}</h3>
                          <p className="mt-1 text-sm text-slate-500">
                            {session.course} · {formatDate(session.startsAt, true)}
                          </p>
                          {session.status === 'activa' && (
                            <p className="mt-1 text-xs font-bold text-[#1769AA]">
                              <Countdown until={session.registrationClosesAt} />
                            </p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill value={session.automationStatus} />
                        <StatusPill value={session.status} />
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
                      <div>
                        <p className="text-xl font-extrabold text-emerald-600">
                          {session.counts.present}
                        </p>
                        <p className="text-xs text-slate-400">Presentes</p>
                      </div>
                      <div>
                        <p className="text-xl font-extrabold text-amber-500">
                          {session.counts.late}
                        </p>
                        <p className="text-xs text-slate-400">Tardanzas</p>
                      </div>
                      <div>
                        <p className="text-xl font-extrabold text-red-500">
                          {session.counts.absent}
                        </p>
                        <p className="text-xs text-slate-400">Ausentes</p>
                      </div>
                    </div>
                    {session.automationError && (
                      <p className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
                        {session.automationError}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState label="sesiones" />
            ))}

          {view === 'qr' && (
            <QrConsole
              initialQr={data.qr}
              operations={operations.qr}
              courses={data.courses}
              settings={data.settings}
              role={data.user.role}
            />
          )}

          {(view === 'asistencias' || view === 'historial' || view === 'reportes') && (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-slate-500">
                  {filteredAttendance.length} registros encontrados
                </p>
                <div className="flex gap-2 print:hidden">
                  <button
                    type="button"
                    onClick={exportCsv}
                    className="flex items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95]"
                  >
                    <Download className="size-4" /> Exportar Excel
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50"
                  >
                    Imprimir / PDF
                  </button>
                </div>
              </div>
              {filteredAttendance.length ? (
                <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm">
                  <table className="w-full min-w-[760px] text-left">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="px-5 py-4">Estudiante</th>
                        <th className="px-5 py-4">Curso</th>
                        <th className="px-5 py-4">Sesión</th>
                        <th className="px-5 py-4">Fecha</th>
                        <th className="px-5 py-4">Estado</th>
                        {data.user.role !== 'estudiante' && (
                          <th className="px-5 py-4">Corrección</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAttendance.map((item) => (
                        <tr key={item.id} className="border-t border-slate-50 text-sm">
                          <td className="px-5 py-4 font-bold">{item.student}</td>
                          <td className="px-5 py-4 text-slate-500">{item.course}</td>
                          <td className="px-5 py-4 text-slate-500">{item.session}</td>
                          <td className="px-5 py-4 text-slate-500">
                            {formatDate(item.date, true)}
                          </td>
                          <td className="px-5 py-4">
                            <StatusPill value={item.status} />
                          </td>
                          {data.user.role !== 'estudiante' && (
                            <td className="px-5 py-4">
                              <AttendanceCorrection
                                id={item.id}
                                status={item.status}
                                correctAttendance={operations.correctAttendance}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState label="asistencias" />
              )}
            </div>
          )}

          {view === 'usuarios' &&
            (data.people.length ? (
              <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm">
                <table className="w-full min-w-[680px] text-left">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-5 py-4">Usuario</th>
                      <th className="px-5 py-4">Correo</th>
                      <th className="px-5 py-4">Rol</th>
                      <th className="px-5 py-4">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.people.map((item) => (
                      <tr key={item.id} className="border-t border-slate-50 text-sm">
                        <td className="px-5 py-4 font-bold">{item.name}</td>
                        <td className="px-5 py-4 text-slate-500">{item.email}</td>
                        <td className="px-5 py-4 capitalize">{item.role}</td>
                        <td className="px-5 py-4">
                          <StatusPill value={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState label="usuarios visibles" />
            ))}

          {view === 'eventos' &&
            (data.events.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {data.events.map((event) => (
                  <article
                    key={event.id}
                    className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between">
                      <div className="rounded-xl bg-violet-50 p-3 text-violet-600">
                        <GraduationCap className="size-5" />
                      </div>
                      <StatusPill value={event.status} />
                    </div>
                    <h3 className="mt-4 text-lg font-extrabold">{event.name}</h3>
                    <p className="mt-2 text-sm text-slate-500">
                      {event.venue} · {formatDate(event.startsAt, true)}
                    </p>
                    <p className="mt-4 text-xs font-bold uppercase tracking-wider text-slate-400">
                      Aforo: {event.capacity}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState label="eventos" />
            ))}

          {view === 'notificaciones' &&
            (data.notifications.length ? (
              <div className="space-y-3">
                {data.notifications.map((item) => (
                  <article
                    key={item.id}
                    className={`rounded-2xl border bg-white p-5 shadow-sm ${item.read ? 'border-slate-100' : 'border-blue-200'}`}
                  >
                    <div className="flex gap-4">
                      <div
                        className={`mt-1 size-2 shrink-0 rounded-full ${item.read ? 'bg-slate-300' : 'bg-[#1769AA]'}`}
                      />
                      <div>
                        <h3 className="font-extrabold">{item.title}</h3>
                        <p className="mt-2 text-sm leading-6 text-slate-500">{item.message}</p>
                        <p className="mt-3 text-xs text-slate-400">
                          {formatDate(item.createdAt, true)}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState label="notificaciones" />
            ))}

          {view === 'automatizaciones' && (
            <div>
              <div className="mb-5 flex flex-col justify-between gap-4 rounded-2xl border border-blue-100 bg-blue-50 p-5 sm:flex-row sm:items-center">
                <div>
                  <p className="text-sm font-bold text-[#1769AA]">
                    Runner del servidor · America/Lima
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    El motor revisa tareas cada 15 segundos y renueva códigos con vigencia de{' '}
                    {data.settings.qrLifetimeSeconds} segundos.
                  </p>
                </div>
                {data.user.role === 'administrador' && (
                  <AutomationRecovery run={operations.runAutomation} />
                )}
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                {data.automations.map((automation) => (
                  <article
                    key={automation.id}
                    className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
                  >
                    <div className="flex items-start justify-between">
                      <div className="rounded-xl bg-blue-50 p-3 text-[#1769AA]">
                        <Sparkles className="size-5" />
                      </div>
                      <StatusPill value={automation.enabled ? 'activo' : 'inactivo'} />
                    </div>
                    <h3 className="mt-4 font-extrabold">{automation.name}</h3>
                    <p className="mt-2 text-sm text-slate-500">
                      Última ejecución:{' '}
                      {automation.lastRunAt ? formatDate(automation.lastRunAt, true) : 'Pendiente'}
                    </p>
                    <p className="mt-4 text-xs font-bold uppercase tracking-wider text-[#1769AA]">
                      {automation.cron}
                    </p>
                    {automation.lastResult && (
                      <p className="mt-3 text-xs text-slate-400">
                        Preparadas {automation.lastResult.prepared || 0} · Activadas{' '}
                        {automation.lastResult.activated || 0} · Cerradas{' '}
                        {automation.lastResult.closed || 0} · Fallos{' '}
                        {automation.lastResult.failed || 0}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}

          {view === 'configuracion' && data.user.role === 'administrador' && (
            <div className="space-y-6">
              <SettingsForm
                settings={data.settings}
                updateAttendanceSettings={operations.updateAttendanceSettings}
              />
              <CalendarForm createCalendarException={operations.createCalendarException} />
              <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                <h2 className="font-extrabold">Datos maestros</h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                  La gestión de estudiantes, docentes, cursos, matrículas, horarios y eventos estará
                  disponible cuando se implemente el módulo de administración.
                </p>
              </div>
              {data.calendar.length > 0 && (
                <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
                  <h2 className="font-extrabold">Próximas excepciones</h2>
                  <div className="mt-4 space-y-3">
                    {data.calendar.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between rounded-xl bg-slate-50 p-4"
                      >
                        <div>
                          <p className="font-bold">{item.reason}</p>
                          <p className="mt-1 text-xs text-slate-400">
                            {formatDate(item.date)} · {item.kind}
                          </p>
                        </div>
                        <StatusPill value={item.active ? 'activo' : 'inactivo'} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {(view === 'auditoria' || view === 'perfil') && (
            <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
              <div className="mb-6 flex items-center gap-4">
                <div className="rounded-xl bg-blue-50 p-3 text-[#1769AA]">
                  <ShieldCheck className="size-6" />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold">{title}</h2>
                  <p className="text-sm text-slate-400">{subtitle}</p>
                </div>
              </div>
              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Nombre
                  </dt>
                  <dd className="mt-2 font-bold">{data.user.name}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Correo
                  </dt>
                  <dd className="mt-2 font-bold">{data.user.email}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">Rol</dt>
                  <dd className="mt-2 font-bold">{roleLabel[data.user.role]}</dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-4">
                  <dt className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    Seguridad
                  </dt>
                  <dd className="mt-2 font-bold text-emerald-600">Sesión protegida</dd>
                </div>
              </dl>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
