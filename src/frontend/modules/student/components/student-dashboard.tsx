'use client'

import {
  AlertCircle,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GraduationCap,
  MapPin,
  Megaphone,
  QrCode,
  TrendingUp,
  UserX,
} from 'lucide-react'
import type { StudentPanelSnapshot, StudentSection } from '@/shared/contracts/student'
import {
  DAY_NAMES,
  formatDateKey,
  formatLongDateKey,
  formatTime,
  dayOfWeek,
} from '@/frontend/utils/format'
import {
  Card,
  EmptyState,
  Metric,
  StatCard,
  DashboardHero,
} from '@/frontend/modules/teacher/components/ui'
import { AttendanceDonut, DistributionBar, isoDateKey } from './student-ui'

const NOTIFICATION_LABELS: Record<string, string> = {
  sistema: 'Comunicado',
  curso: 'Aviso de curso',
  asistencia: 'Sesión y asistencia',
}

/**
 * Ícono y color por tipo de notificación para que el estudiante identifique
 * rápidamente si el aviso es del sistema, de un curso o de asistencia.
 */
const NOTIFICATION_STYLES: Record<
  string,
  { icon: typeof Bell; className: string; iconClassName: string }
> = {
  sistema: {
    icon: Megaphone,
    className: 'bg-violet-50 text-violet-600',
    iconClassName: 'text-violet-600',
  },
  curso: {
    icon: BookOpen,
    className: 'bg-teal-50 text-teal-600',
    iconClassName: 'text-teal-600',
  },
  asistencia: {
    icon: QrCode,
    className: 'bg-sky-50 text-sky-600',
    iconClassName: 'text-sky-600',
  },
}

/** Color de la barra de asistencia según el porcentaje del curso. */
function rateBarClass(rate: number): string {
  if (rate >= 75) return 'bg-gradient-to-r from-emerald-400 to-teal-500'
  if (rate >= 50) return 'bg-gradient-to-r from-amber-400 to-orange-500'
  return 'bg-gradient-to-r from-rose-400 to-red-500'
}

export default function StudentDashboard({
  snapshot,
  onNavigate,
}: {
  snapshot: StudentPanelSnapshot
  onNavigate: (section: StudentSection) => void
}) {
  const { stats, profile } = snapshot
  const weekday = dayOfWeek(snapshot.todayKey)
  const total = stats.totalRecords
  const nextSession = snapshot.activeSessions[0]
  const firstName = profile?.fullName?.trim().split(/\s+/)[0] || 'Estudiante'
  const todaySchedules = snapshot.courses
    .flatMap((course) =>
      course.schedules
        .filter((schedule) => schedule.status === 'activo' && schedule.dayOfWeek === weekday)
        .map((schedule) => ({
          ...schedule,
          courseCode: course.code,
          courseName: course.name,
        })),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
  const latestNotifications = snapshot.notifications.slice(0, 3)

  return (
    <div className="space-y-5">
      {/* Portada del estudiante: saludo personalizado y accesos directos a QR y asistencia. */}
      <DashboardHero
        variant="student"
        eyebrow="Panel del estudiante"
        icon={GraduationCap}
        title={`Hola, ${firstName}`}
        description="Revisa tu asistencia, tus clases de hoy y tus avisos académicos en un solo lugar."
      >
        <button
          type="button"
          onClick={() => onNavigate('qr')}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#0a3d3a] shadow-lg shadow-teal-950/20 transition hover:-translate-y-0.5 hover:bg-emerald-50 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
          <QrCode className="size-4" aria-hidden="true" />
          Escanear QR
        </button>
        <button
          type="button"
          onClick={() => onNavigate('asistencia')}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
        >
          <CheckCircle2 className="size-4" aria-hidden="true" />
          Ver mi asistencia
        </button>
      </DashboardHero>

      {!profile?.hasAcademicProfile && (
        <div className="flex items-start gap-3 rounded-3xl border border-amber-200 bg-amber-50/90 px-5 py-4 text-sm text-amber-900 shadow-sm">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-amber-600 ring-1 ring-amber-100">
            <AlertCircle className="size-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-extrabold">Tu perfil académico aún está pendiente</p>
            <p className="mt-1 leading-6">
              La cuenta existe, pero administración todavía no registró tu código de estudiante ni
              tu matrícula. Cuando lo haga, tus cursos y tu asistencia aparecerán automáticamente.
            </p>
          </div>
        </div>
      )}

      {/* Indicadores principales: cursos, clases asistidas, tardanzas y ausencias. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Cursos matriculados"
          value={stats.courses}
          hint="Matrículas activas en el periodo"
          icon={BookOpen}
          tone="blue"
        />
        <StatCard
          label="Clases asistidas"
          value={stats.attended}
          hint={`${stats.present} presentes · ${stats.late} tardanzas`}
          icon={CheckCircle2}
          tone="green"
        />
        <StatCard
          label="Tardanzas"
          value={stats.late}
          hint="Registros después de la tolerancia"
          icon={Clock3}
          tone="amber"
        />
        <StatCard
          label="Ausencias"
          value={stats.absent}
          hint={`${stats.justified} justificación(es) registrada(s)`}
          icon={UserX}
          tone="red"
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* Anillo de asistencia + distribución por estado. */}
        <Card title="Porcentaje de asistencia" description="Calculado sobre tus registros de clase">
          <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:justify-around">
            <AttendanceDonut value={stats.attendanceRate} />
            <div className="w-full max-w-xs space-y-3.5">
              <DistributionBar
                label="Presente"
                value={stats.present}
                total={total}
                tone="bg-gradient-to-r from-emerald-400 to-teal-500"
              />
              <DistributionBar
                label="Tardanza"
                value={stats.late}
                total={total}
                tone="bg-gradient-to-r from-amber-300 to-orange-400"
              />
              <DistributionBar
                label="Ausente"
                value={stats.absent}
                total={total}
                tone="bg-gradient-to-r from-rose-400 to-red-500"
              />
              <DistributionBar
                label="Justificado"
                value={stats.justified}
                total={total}
                tone="bg-gradient-to-r from-sky-400 to-cyan-500"
              />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Metric label="Registros" value={stats.totalRecords} tone="slate" />
                <Metric label="Asistidas" value={stats.attended} tone="green" />
              </div>
            </div>
          </div>
          <p className="mt-5 flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500">
            <TrendingUp className="mt-0.5 size-4 shrink-0 text-teal-600" aria-hidden="true" />
            El porcentaje considera presentes y tardanzas sobre el total de registros. Las
            justificaciones se muestran aparte.
          </p>
        </Card>

        <div className="space-y-5">
          {/* Clases programadas para el día actual. */}
          <Card
            title="Clases de hoy"
            description={`${formatLongDateKey(snapshot.todayKey)} · ${DAY_NAMES[weekday] ?? ''}`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('cursos')}
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-100 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100"
              >
                Ver cursos <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            }
          >
            {todaySchedules.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="Sin clases programadas hoy"
                message="Cuando tu horario tenga un bloque para este día aparecerá aquí."
              />
            ) : (
              <ul className="space-y-2.5">
                {todaySchedules.map((schedule) => (
                  <li
                    key={schedule.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition hover:border-teal-200 hover:bg-white hover:shadow-sm"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-teal-500 to-cyan-600 text-white shadow-md shadow-teal-900/15">
                        <BookOpen className="size-5" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-[#102A43]">
                          {schedule.courseCode} · {schedule.courseName}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                          <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                          {schedule.classroom || 'Aula por confirmar'}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-xl bg-white px-3 py-1.5 font-mono text-xs font-bold text-teal-700 ring-1 ring-teal-100">
                      {schedule.startTime} – {schedule.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* Acceso destacado al escáner QR; cambia de estilo si hay una sesión activa. */}
          <Card
            title="Escáner QR"
            description="Registro dinámico con token renovable"
            action={
              <button
                type="button"
                onClick={() => onNavigate('qr')}
                className="inline-flex items-center gap-1.5 rounded-full border border-teal-100 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100"
              >
                Abrir <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            }
          >
            {nextSession ? (
              <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#062a2a] via-[#0b4a44] to-[#0f766e] p-4 text-white sm:p-5">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-8 -top-10 size-32 rounded-full bg-emerald-300/20 blur-2xl"
                />
                <div className="relative flex flex-wrap items-center gap-4">
                  <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-white/10 text-emerald-200 ring-1 ring-white/20 backdrop-blur">
                    <QrCode className="size-7" aria-hidden="true" />
                    <span aria-hidden="true" className="absolute -right-1 -top-1 flex size-3">
                      <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-300 opacity-60" />
                      <span className="relative inline-flex size-3 rounded-full bg-emerald-300 ring-2 ring-[#0b4a44]" />
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold">
                      {nextSession.courseCode} · {nextSession.courseName}
                    </p>
                    <p className="mt-1 text-xs text-emerald-100/85">
                      Registro disponible · cierra a las{' '}
                      {formatTime(nextSession.registrationClosesAt)}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-300/15 px-2.5 py-1 text-[11px] font-bold text-emerald-100 ring-1 ring-emerald-200/30">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-300" />
                        Sesión activa
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('qr')}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-teal-900 shadow-sm transition hover:bg-emerald-50"
                      >
                        Escanear ahora <ArrowRight className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white text-slate-400 ring-1 ring-slate-200">
                  <QrCode className="size-7" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[#102A43]">Sin sesión activa</p>
                  <p className="mt-1 text-xs leading-5 text-slate-500">
                    El docente abre la sesión al iniciar la clase. Cuando haya una sesión activa,
                    podrás escanear el código QR aquí.
                  </p>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Últimos avisos con color e ícono según su tipo. */}
        <Card
          title="Notificaciones recientes"
          description={
            stats.unreadNotifications > 0 ? `${stats.unreadNotifications} sin leer` : 'Todo al día'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate('notificaciones')}
              className="inline-flex items-center gap-1.5 rounded-full border border-teal-100 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-700 transition hover:bg-teal-100"
            >
              Ver todas <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          }
        >
          {latestNotifications.length === 0 ? (
            <EmptyState
              icon={Bell}
              title="Sin notificaciones"
              message="Aquí verás los avisos de tus docentes y los comunicados académicos."
            />
          ) : (
            <ul className="space-y-2.5">
              {latestNotifications.map((notification) => {
                const style = NOTIFICATION_STYLES[notification.type] ?? {
                  icon: Bell,
                  className: 'bg-slate-100 text-slate-500',
                  iconClassName: 'text-slate-500',
                }
                const Icon = style.icon
                return (
                  <li
                    key={notification.id}
                    className={
                      'flex items-start gap-3 rounded-2xl border p-3.5 transition ' +
                      (notification.read
                        ? 'border-slate-200/80 bg-slate-50/50'
                        : 'border-teal-200/70 bg-teal-50/40')
                    }
                  >
                    <span
                      className={
                        'grid size-10 shrink-0 place-items-center rounded-xl ' + style.className
                      }
                    >
                      <Icon className={'size-4 ' + style.iconClassName} aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#102A43]">{notification.title}</p>
                      <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">
                        {notification.body}
                      </p>
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-400">
                        {NOTIFICATION_LABELS[notification.type] ?? notification.type} ·{' '}
                        {formatDateKey(isoDateKey(notification.createdAt))}
                      </p>
                    </div>
                    {!notification.read && (
                      <span className="shrink-0 rounded-full bg-teal-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm">
                        Nueva
                      </span>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        {/* Tabla compacta con el avance de asistencia por cada curso matriculado. */}
        <Card title="Resumen por curso" description="Tu asistencia en cada matrícula">
          {snapshot.courses.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title="Sin cursos matriculados"
              message="Cuando administración registre tu matrícula, tus cursos aparecerán en este resumen."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th className="pb-3 pr-3 font-bold">Curso</th>
                    <th className="pb-3 pr-3 font-bold">Asistencia</th>
                    <th className="pb-3 text-right font-bold">Registros</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.courses.map((course) => (
                    <tr key={course.id} className="transition hover:bg-teal-50/30">
                      <td className="py-3 pr-3">
                        <span className="font-bold text-[#102A43]">{course.code}</span>
                        <span className="block text-xs text-slate-500">{course.name}</span>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200/60">
                            <div
                              className={
                                'h-full rounded-full ' + rateBarClass(course.attendanceRate)
                              }
                              style={{ width: `${course.attendanceRate}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold tabular-nums text-slate-600">
                            {course.attendanceRate}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums text-slate-700">
                        {course.totalRecords}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
