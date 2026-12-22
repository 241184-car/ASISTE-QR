'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react'
import { useAuth } from '@/frontend/modules/authentication/components/auth-provider'
import { signOutApp } from '@/frontend/modules/authentication/services/auth-client'
import type { TeacherPanelSnapshot, TeacherSection } from '@/shared/contracts/teacher'
import { fetchTeacherPanel, type TokenProvider } from '../services/teacher-client'
import { initials } from '@/frontend/utils/format'
import TeacherDashboard from './teacher-dashboard'
import { CoursesSection, SchedulesSection, StudentsSection } from './teacher-academics'
import { SessionsSection } from './teacher-attendance'
import { QrMonitor } from '@/frontend/modules/attendance/components/qr-monitor'
import { ErrorBanner, LoadingBlock } from './ui'
import AttendanceReportsPanel from '@/frontend/modules/reports/components/attendance-reports-panel'

/**
 * Secciones del panel docente.
 * `subtitle` se muestra en la cabecera y resume qué hace cada módulo.
 */
const sections: {
  id: TeacherSection
  title: string
  subtitle: string
  icon: typeof LayoutDashboard
}[] = [
  {
    id: 'resumen',
    title: 'Resumen',
    subtitle: 'Actividad académica y asistencia del día.',
    icon: LayoutDashboard,
  },
  {
    id: 'cursos',
    title: 'Cursos',
    subtitle: 'Cursos que tienes asignados en el periodo.',
    icon: BookOpen,
  },
  {
    id: 'asistencia',
    title: 'Asistencia',
    subtitle: 'Listas de asistencia de tus sesiones y su detalle.',
    icon: ClipboardList,
  },
  {
    id: 'reportes',
    title: 'Reportes',
    subtitle: 'Consulta asistencia por curso, periodo y sesión.',
    icon: ClipboardList,
  },
  {
    id: 'estudiantes',
    title: 'Estudiantes',
    subtitle: 'Estudiantes matriculados en tus cursos.',
    icon: GraduationCap,
  },
  {
    id: 'horarios',
    title: 'Horarios',
    subtitle: 'Bloques semanales y aulas de tus cursos.',
    icon: CalendarDays,
  },
  {
    id: 'qr',
    title: 'Monitor QR',
    subtitle: 'Código QR autónomo según tus horarios y ventana de registro.',
    icon: QrCode,
  },
]

/**
 * Navegación agrupada del docente:
 * separa la vista general, la gestión diaria de clases y el seguimiento/analítica.
 * El docente usa una identidad azul/índigo para distinguirse del estudiante (teal).
 */
const navGroups: { label: string; ids: TeacherSection[] }[] = [
  { label: 'Vista general', ids: ['resumen'] },
  {
    label: 'Gestión de clases',
    ids: ['cursos', 'asistencia', 'estudiantes', 'horarios'],
  },
  { label: 'Control y análisis', ids: ['reportes', 'qr'] },
]

const AUTO_REFRESH_MS = 45_000

export default function TeacherPanel({ token }: { token: TokenProvider }) {
  const { profile } = useAuth()
  const [section, setSection] = useState<TeacherSection>('resumen')
  const [snapshot, setSnapshot] = useState<TeacherPanelSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const loadRef = useRef<Promise<void> | null>(null)

  const load = useCallback(
    async (mode: 'initial' | 'refresh' | 'auto' = 'refresh') => {
      if (loadRef.current) {
        if (mode === 'auto') return
        await loadRef.current.catch(() => undefined)
      }
      const task = (async () => {
        if (mode === 'initial') setLoading(true)
        else if (mode === 'refresh') setRefreshing(true)
        if (mode !== 'auto') setError('')
        try {
          const next = await fetchTeacherPanel(token)
          setSnapshot(next)
          setError('')
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : 'No se pudo cargar el panel docente.')
        } finally {
          setLoading(false)
          setRefreshing(false)
        }
      })()
      loadRef.current = task
      try {
        await task
      } finally {
        if (loadRef.current === task) loadRef.current = null
      }
    },
    [token],
  )

  useEffect(() => {
    void load('initial')
  }, [load])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void load('auto')
    }
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load('auto')
    }, AUTO_REFRESH_MS)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    window.addEventListener('focus', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
      window.removeEventListener('focus', refreshWhenVisible)
    }
  }, [load])

  function navigate(next: TeacherSection) {
    setSection(next)
    setMenuOpen(false)
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function showQr() {
    navigate('qr')
  }

  const meta = sections.find((item) => item.id === section) ?? sections[0]
  const ActiveIcon = meta.icon
  const name = profile?.fullName || profile?.email || 'Docente'

  return (
    <main className="min-h-screen bg-[#EEF3F8] lg:grid lg:grid-cols-[272px_minmax(0,1fr)]">
      {menuOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-sm lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      {/* Barra lateral: fija en escritorio y deslizable en móvil, con identidad azul docente. */}
      <aside
        id="teacher-sidebar"
        className={
          'fixed inset-y-0 left-0 z-40 flex w-72 flex-col gap-5 overflow-x-hidden overflow-y-auto bg-gradient-to-b from-[#0a1830] via-[#132a4d] to-[#0b1b36] p-5 text-white shadow-2xl shadow-slate-950/40 transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 lg:shadow-none ' +
          (menuOpen ? 'translate-x-0' : '-translate-x-full')
        }
        aria-label="Menú del panel docente"
      >
        {/* Halos decorativos recortados para que no produzcan scroll en la barra lateral. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -right-20 top-24 size-60 rounded-full bg-[#4f7cff]/20 blur-3xl" />
          <div className="absolute -bottom-16 -left-16 size-48 rounded-full bg-sky-300/10 blur-3xl" />
        </div>

        <div className="relative flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#2f8bd4] to-[#1769AA] text-sm font-black shadow-lg shadow-blue-950/40 ring-1 ring-white/20">
              AQ
            </span>
            <div>
              <p className="text-lg font-extrabold tracking-tight">
                ASISTE <span className="text-sky-300">QR</span>
              </p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-200/65">
                Panel docente
              </p>
            </div>
          </div>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-xl text-blue-50 transition hover:bg-white/10 lg:hidden"
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="relative rounded-2xl border border-white/10 bg-white/[0.06] p-3.5 backdrop-blur">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#2f8bd4] to-[#1769AA] text-xs font-black text-white shadow-lg shadow-blue-950/30 ring-1 ring-white/20">
              {initials(name)}
            </span>
            <div className="min-w-0">
              <p className="line-clamp-2 text-[13px] font-bold leading-tight">{name}</p>
              <p className="mt-0.5 truncate text-[10px] text-blue-100/65">
                {profile?.email || 'Cuenta docente'}
              </p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200 ring-1 ring-emerald-300/20">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-300" />
              Rol docente
            </span>
            <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold text-blue-100">
              UNAMBA
            </span>
          </div>
        </div>

        <nav
          aria-label="Secciones del panel docente"
          className="relative flex flex-1 flex-col gap-4"
        >
          {navGroups.map((group) => (
            <div key={group.label}>
              <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-200/45">
                {group.label}
              </p>
              <div className="flex flex-col gap-1">
                {group.ids.map((id) => {
                  const item = sections.find((entry) => entry.id === id)
                  if (!item) return null
                  const Icon = item.icon
                  const active = section === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={active ? 'page' : undefined}
                      className={
                        'group flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ' +
                        (active
                          ? 'bg-gradient-to-r from-[#1769AA] to-[#2f8bd4] text-white shadow-lg shadow-blue-950/30'
                          : 'text-blue-100/75 hover:bg-white/10 hover:text-white')
                      }
                      onClick={() => navigate(item.id)}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="flex-1">{item.title}</span>
                      {active && (
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-sky-200" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>

        <button
          type="button"
          className="relative flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm font-bold text-blue-50 transition hover:bg-white/10"
          onClick={() => void signOutApp()}
        >
          <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>

      <div className="min-w-0">
        {/* Cabecera fija: módulo activo, estado de actualización automática y perfil docente. */}
        <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#EEF3F8]/85 px-4 py-3 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-6xl items-center gap-3">
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-blue-200 hover:text-[#1769AA] lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              aria-controls="teacher-sidebar"
            >
              <Menu className="size-5" />
            </button>
            <span className="hidden size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-[#1769AA] to-[#0f5a94] text-white shadow-lg shadow-blue-900/15 sm:grid">
              <ActiveIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                <Sparkles className="size-3.5" aria-hidden="true" />
                Panel docente
              </p>
              <h1 className="truncate text-xl font-extrabold tracking-tight text-[#102A43] sm:text-3xl">
                {meta.title}
              </h1>
              <p className="hidden text-sm text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 lg:inline-flex"
                title={`Los datos se actualizan automáticamente cada ${AUTO_REFRESH_MS / 1000} segundos`}
              >
                <span className="relative flex size-2" aria-hidden="true">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
                Actualización automática
              </span>
              <button
                type="button"
                onClick={() => void load('refresh')}
                disabled={refreshing}
                className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:border-blue-200 hover:text-[#1769AA] disabled:opacity-60"
                aria-label="Actualizar datos"
                title={`Actualizar datos (automático cada ${AUTO_REFRESH_MS / 1000} s)`}
              >
                <RefreshCw
                  className={'size-4 ' + (refreshing ? 'animate-spin' : '')}
                  aria-hidden="true"
                />
              </button>
              <span className="hidden items-center gap-2 rounded-full border border-white bg-white py-1.5 pl-1.5 pr-3 shadow-sm ring-1 ring-slate-200 md:flex">
                <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[#1769AA] to-sky-400 text-[11px] font-extrabold text-white">
                  {initials(name)}
                </span>
                <span className="max-w-[150px] truncate text-xs font-bold text-slate-700">
                  {name}
                </span>
              </span>
            </div>
          </div>
        </header>

        <div className="mx-auto w-full max-w-6xl px-4 pb-12 pt-5 sm:px-6 lg:px-8 lg:pb-16">
          {refreshing && (
            <p
              role="status"
              className="mb-4 flex items-center gap-2 text-xs font-semibold text-slate-500"
            >
              <Loader2 className="size-3.5 animate-spin text-[#1769AA]" aria-hidden="true" />{' '}
              Actualizando datos…
            </p>
          )}

          {loading && !snapshot ? (
            <LoadingBlock />
          ) : error && !snapshot ? (
            <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_18px_45px_-30px_rgba(15,42,67,0.35)]">
              <ErrorBanner message={error} onRetry={() => void load('initial')} />
            </div>
          ) : snapshot ? (
            <div className="space-y-5">
              {error && (
                <ErrorBanner
                  message={error}
                  onRetry={() => void load('refresh')}
                  retrying={refreshing}
                />
              )}
              {section === 'resumen' && (
                <TeacherDashboard
                  snapshot={snapshot}
                  teacherName={name}
                  onNavigate={navigate}
                  onShowQr={showQr}
                />
              )}
              {section === 'cursos' && <CoursesSection snapshot={snapshot} />}
              {section === 'estudiantes' && <StudentsSection snapshot={snapshot} />}
              {section === 'horarios' && <SchedulesSection snapshot={snapshot} />}
              {section === 'asistencia' && (
                <SessionsSection
                  snapshot={snapshot}
                  token={token}
                  onRefresh={() => load('refresh')}
                  onShowQr={showQr}
                />
              )}
              {section === 'reportes' && (
                <AttendanceReportsPanel
                  token={token}
                  courses={snapshot.courses.map((course) => ({
                    id: course.id,
                    label: `${course.code} · ${course.name}`,
                    period: course.period,
                  }))}
                />
              )}
              {section === 'qr' && <QrMonitor token={token} />}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  )
}
