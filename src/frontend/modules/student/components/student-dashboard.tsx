'use client'

import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GraduationCap,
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
import { Badge, Card, EmptyState, Metric, StatCard } from '@/frontend/modules/teacher/components/ui'
import { AttendanceDonut, DistributionBar, isoDateKey } from './student-ui'

const NOTIFICATION_LABELS: Record<string, string> = {
  sistema: 'Comunicado',
  curso: 'Aviso de curso',
  asistencia: 'Sesión y asistencia',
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
      {!profile?.hasAcademicProfile && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <p className="font-extrabold">Tu perfil académico aún está pendiente</p>
          <p className="mt-1 leading-6">
            La cuenta existe, pero administración todavía no registró tu código de estudiante ni tu
            matrícula. Cuando lo haga, tus cursos y tu asistencia aparecerán automáticamente.
          </p>
        </div>
      )}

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

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <Card title="Porcentaje de asistencia" description="Calculado sobre tus registros de clase">
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-around">
            <AttendanceDonut value={stats.attendanceRate} />
            <div className="w-full max-w-xs space-y-3">
              <DistributionBar
                label="Presente"
                value={stats.present}
                total={total}
                tone="bg-emerald-500"
              />
              <DistributionBar
                label="Tardanza"
                value={stats.late}
                total={total}
                tone="bg-amber-400"
              />
              <DistributionBar
                label="Ausente"
                value={stats.absent}
                total={total}
                tone="bg-red-400"
              />
              <DistributionBar
                label="Justificado"
                value={stats.justified}
                total={total}
                tone="bg-sky-400"
              />
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Metric label="Registros" value={stats.totalRecords} tone="slate" />
                <Metric label="Asistidas" value={stats.attended} tone="green" />
              </div>
            </div>
          </div>
          <p className="mt-5 flex items-start gap-2 text-xs leading-5 text-slate-500">
            <TrendingUp className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
            El porcentaje considera presentes y tardanzas sobre el total de registros. Las
            justificaciones se muestran aparte.
          </p>
        </Card>

        <div className="space-y-5">
          <Card
            title="Clases de hoy"
            description={`${formatLongDateKey(snapshot.todayKey)} · ${DAY_NAMES[weekday] ?? ''}`}
            action={
              <button
                type="button"
                onClick={() => onNavigate('cursos')}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
              >
                Ver cursos <ArrowRight className="size-4" />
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
              <ul className="divide-y divide-slate-100">
                {todaySchedules.map((schedule) => (
                  <li
                    key={schedule.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-[#102A43]">
                        {schedule.courseCode} · {schedule.courseName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {schedule.classroom || 'Aula por confirmar'}
                      </p>
                    </div>
                    <span className="rounded-xl bg-[#EAF4FC] px-3 py-1.5 font-mono text-xs font-bold text-[#1769AA]">
                      {schedule.startTime} – {schedule.endTime}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Escáner QR"
            description="Registro dinámico con token renovable"
            action={
              <button
                type="button"
                onClick={() => onNavigate('qr')}
                className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
              >
                Abrir <ArrowRight className="size-4" />
              </button>
            }
          >
            {nextSession ? (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-100 bg-emerald-50/70 px-4 py-4">
                <span className="grid size-12 place-items-center rounded-2xl bg-white text-emerald-600 ring-1 ring-emerald-100">
                  <QrCode className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[#102A43]">
                    {nextSession.courseCode} · {nextSession.courseName}
                  </p>
                  <p className="mt-0.5 text-xs text-emerald-700">
                    Registro disponible · cierra a las{' '}
                    {formatTime(nextSession.registrationClosesAt)}
                  </p>
                </div>
                <Badge tone="green">Sesión activa</Badge>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-100 bg-slate-50/70 px-4 py-4">
                <span className="grid size-12 place-items-center rounded-2xl bg-white text-slate-400 ring-1 ring-slate-200">
                  <QrCode className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-[#102A43]">Sin sesión activa</p>
                  <p className="mt-0.5 text-xs text-slate-500">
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
        <Card
          title="Notificaciones recientes"
          description={
            stats.unreadNotifications > 0 ? `${stats.unreadNotifications} sin leer` : 'Todo al día'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate('notificaciones')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
            >
              Ver todas <ArrowRight className="size-4" />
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
            <ul className="space-y-2">
              {latestNotifications.map((notification) => (
                <li
                  key={notification.id}
                  className="flex items-start gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <span
                    className={
                      'mt-1 size-2 shrink-0 rounded-full ' +
                      (notification.read ? 'bg-slate-300' : 'bg-[#1769AA]')
                    }
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#102A43]">{notification.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-5 text-slate-500">
                      {notification.body}
                    </p>
                    <p className="mt-1 text-[11px] font-semibold text-slate-400">
                      {NOTIFICATION_LABELS[notification.type] ?? notification.type} ·{' '}
                      {formatDateKey(isoDateKey(notification.createdAt))}
                    </p>
                  </div>
                  {!notification.read && <Badge tone="blue">Nueva</Badge>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Resumen por curso" description="Tu asistencia en cada matrícula">
          {snapshot.courses.length === 0 ? (
            <EmptyState
              icon={GraduationCap}
              title="Sin cursos matriculados"
              message="Cuando administración registre tu matrícula, tus cursos aparecerán en este resumen."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="pb-2 pr-3 font-bold">Curso</th>
                    <th className="pb-2 pr-3 font-bold">Asistencia</th>
                    <th className="pb-2 text-right font-bold">Registros</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.courses.map((course) => (
                    <tr key={course.id}>
                      <td className="py-2.5 pr-3">
                        <span className="font-bold text-[#102A43]">{course.code}</span>
                        <span className="block text-xs text-slate-500">{course.name}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-[#1769AA]"
                              style={{ width: `${course.attendanceRate}%` }}
                            />
                          </div>
                          <span className="text-xs font-bold tabular-nums text-slate-600">
                            {course.attendanceRate}%
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-semibold tabular-nums text-slate-700">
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
