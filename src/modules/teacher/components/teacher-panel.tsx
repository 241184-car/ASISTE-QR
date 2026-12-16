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
  X,
} from 'lucide-react'
import { useAuth } from '@/modules/authentication/components/auth-provider'
import { signOutApp } from '@/modules/authentication/services/auth-client'
import type { TeacherPanelSnapshot, TeacherSection } from '../teacher-data'
import { fetchTeacherPanel, runTeacherAction, type TokenProvider } from '../services/teacher-client'
import { initials } from '../format'
import TeacherDashboard from './teacher-dashboard'
import { CoursesSection, SchedulesSection, StudentsSection } from './teacher-academics'
import { SessionsSection } from './teacher-attendance'
import { QrSection } from './teacher-qr'
import { ErrorBanner, LoadingBlock } from './ui'
import AttendanceReportsPanel from '@/modules/reports/components/attendance-reports-panel'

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
    id: 'asistencia',
    title: 'Asistencia',
    subtitle: 'Abre, cierra y consulta las sesiones de clase.',
    icon: ClipboardList,
  },
  {
    id: 'reportes',
    title: 'Reportes',
    subtitle: 'Consulta asistencia por curso, periodo y sesión.',
    icon: ClipboardList,
  },
  {
    id: 'qr',
    title: 'Código QR',
    subtitle: 'Proyección del código QR y asistencias en vivo.',
    icon: QrCode,
  },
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
  const [qrSessionId, setQrSessionId] = useState<string | undefined>()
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
          setError(
            reason instanceof Error ? reason.message : 'No se pudo cargar el panel docente.',
          )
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

  function showQr(sessionId: string) {
    setQrSessionId(sessionId)
    navigate('qr')
  }

  async function openAndShowQr(scheduleId: string, dateKey: string) {
    try {
      const result = await runTeacherAction(token, {
        action: 'open-session',
        scheduleId,
        dateKey,
      })
      await load('refresh')
      if (result.sessionId) showQr(result.sessionId)
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : 'No se pudo abrir la sesión de la clase.',
      )
    }
  }

  const meta = sections.find((item) => item.id === section) ?? sections[0]
  const name = profile?.fullName || profile?.email || 'Docente'

  return (
    <main className="min-h-screen bg-[#F3F6F9] lg:grid lg:grid-cols-[264px_minmax(0,1fr)]">
      {menuOpen && (
        <button
          type="button"
          aria-label="Cerrar menú"
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside
        id="teacher-sidebar"
        className={
          'fixed inset-y-0 left-0 z-40 flex w-72 flex-col gap-5 overflow-y-auto bg-[#102A43] p-5 text-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:translate-x-0 ' +
          (menuOpen ? 'translate-x-0' : '-translate-x-full')
        }
        aria-label="Menú del panel docente"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[#1769AA] font-black">
              AQ
            </span>
            <span className="text-lg font-extrabold">ASISTE QR</span>
          </div>
          <button
            type="button"
            className="grid size-9 place-items-center rounded-lg text-blue-100 hover:bg-white/10 lg:hidden"
            onClick={() => setMenuOpen(false)}
            aria-label="Cerrar menú"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#1769AA] text-xs font-extrabold">
              {initials(name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{name}</p>
              <p className="truncate text-[11px] text-blue-100/70">
                {profile?.email || 'Cuenta docente'}
              </p>
            </div>
          </div>
          <span className="mt-2 inline-flex rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-400/20">
            Rol docente
          </span>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Secciones del panel docente">
          {sections.map((item) => {
            const Icon = item.icon
            const active = section === item.id
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                className={
                  'flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold ' +
                  (active ? 'bg-[#1769AA] text-white' : 'text-blue-100 hover:bg-white/10')
                }
                onClick={() => navigate(item.id)}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.title}
              </button>
            )
          })}
        </nav>

        <button
          type="button"
          className="mt-auto flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-blue-100 hover:bg-white/10"
          onClick={() => void signOutApp()}
        >
          <LogOut className="size-4" aria-hidden="true" /> Cerrar sesión
        </button>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-[#F3F6F9]/95 px-4 py-3 backdrop-blur sm:px-6 lg:static lg:border-0 lg:bg-transparent lg:px-8 lg:pb-0 lg:pt-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 lg:hidden"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir menú"
              aria-controls="teacher-sidebar"
            >
              <Menu className="size-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                Panel docente
              </p>
              <h1 className="truncate text-xl font-extrabold text-[#102A43] sm:text-3xl">
                {meta.title}
              </h1>
              <p className="hidden text-sm text-slate-500 sm:block">{meta.subtitle}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void load('refresh')}
                disabled={refreshing}
                className="grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-60"
                aria-label="Actualizar datos"
                title={`Actualizar datos (automático cada ${AUTO_REFRESH_MS / 1000} s)`}
              >
                <RefreshCw className={'size-4 ' + (refreshing ? 'animate-spin' : '')} />
              </button>
              <span className="hidden items-center gap-2 rounded-full bg-white py-1.5 pl-1.5 pr-3 ring-1 ring-slate-200 md:flex">
                <span className="grid size-7 place-items-center rounded-full bg-[#EAF4FC] text-[11px] font-extrabold text-[#1769AA]">
                  {initials(name)}
                </span>
                <span className="max-w-[150px] truncate text-xs font-bold text-slate-700">
                  {name}
                </span>
              </span>
            </div>
          </div>
        </header>

        <div className="px-4 pb-12 pt-5 sm:px-6 lg:px-8">
          {refreshing && (
            <p
              role="status"
              className="mb-3 flex items-center gap-2 text-xs font-semibold text-slate-500"
            >
              <Loader2 className="size-3.5 animate-spin text-[#1769AA]" /> Actualizando datos…
            </p>
          )}

          {loading && !snapshot ? (
            <LoadingBlock />
          ) : error && !snapshot ? (
            <div className="rounded-2xl border border-slate-100 bg-white p-6 shadow-sm">
              <ErrorBanner message={error} onRetry={() => void load('initial')} />
            </div>
          ) : snapshot ? (
            <div className="space-y-4">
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
                  onNavigate={navigate}
                  onShowQr={showQr}
                  onOpenAndShowQr={openAndShowQr}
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
              {section === 'qr' && (
                <QrSection
                  snapshot={snapshot}
                  token={token}
                  initialSessionId={qrSessionId}
                  onShowSessions={() => navigate('asistencia')}
                  onRefreshPanel={() => void load('refresh')}
                />
              )}
            </div>
          ) : null}
        </div>
      </div>
    </main>
  )
}
