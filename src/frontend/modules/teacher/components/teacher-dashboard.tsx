'use client'

import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ClipboardCheck,
  Clock3,
  MapPin,
  QrCode,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react'
import type { TeacherPanelSnapshot, TeacherSection } from '@/shared/contracts/teacher'
import { formatRemaining, selectCurrentClass, type CurrentClassPhase } from '../utils/current-class'
import {
  DAY_NAMES,
  formatDateKey,
  formatLongDateKey,
  formatTime,
  dayOfWeek,
} from '@/frontend/utils/format'
import { Badge, Card, DashboardHero, EmptyState, Metric, StatCard, type Tone } from './ui'
import { useServerNow } from '@/frontend/hooks/use-server-now'

const PHASE_META: Record<CurrentClassPhase, { label: string; tone: Tone }> = {
  activa: { label: 'En curso', tone: 'green' },
  proxima: { label: 'Próxima', tone: 'blue' },
  finalizada: { label: 'Finalizada', tone: 'slate' },
  cancelada: { label: 'Cancelada', tone: 'red' },
}

/** Fondos y colores del bloque "Clase de ahora" según el estado de la clase. */
const PHASE_SURFACE: Record<CurrentClassPhase, string> = {
  activa: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50 via-white to-teal-50',
  proxima: 'border-sky-200/80 bg-gradient-to-br from-sky-50 via-white to-indigo-50',
  finalizada: 'border-slate-200 bg-gradient-to-br from-slate-50 via-white to-slate-100/70',
  cancelada: 'border-rose-200 bg-gradient-to-br from-rose-50 via-white to-rose-50',
}

const PHASE_TILE: Record<CurrentClassPhase, string> = {
  activa: 'bg-gradient-to-br from-emerald-500 to-teal-500 shadow-emerald-500/25',
  proxima: 'bg-gradient-to-br from-[#1769AA] to-sky-400 shadow-blue-500/25',
  finalizada: 'bg-gradient-to-br from-slate-500 to-slate-400 shadow-slate-500/20',
  cancelada: 'bg-gradient-to-br from-rose-500 to-red-500 shadow-rose-500/25',
}

/**
 * Tarjeta destacada con la clase relevante del docente en este momento.
 * Prioriza una clase en curso, luego la próxima y finalmente la última finalizada.
 * Muestra cuenta regresiva y un acceso directo al Monitor QR cuando la sesión está activa.
 */
function CurrentClassCard({
  snapshot,
  onShowQr,
}: {
  snapshot: TeacherPanelSnapshot
  onShowQr: () => void
}) {
  const now = useServerNow(snapshot.now)
  const current = selectCurrentClass(snapshot.occurrences, now)

  if (!current) {
    return (
      <Card
        title="Clase de ahora"
        description="Estado según el horario, calendario y excepciones vigentes."
      >
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
            <CalendarDays className="size-6" aria-hidden="true" />
          </span>
          <p className="text-sm text-slate-500">No tienes clases programadas para hoy.</p>
        </div>
      </Card>
    )
  }

  const { occurrence, phase, countdownSeconds, effectiveClosesAt } = current
  const meta = PHASE_META[phase]
  const session = snapshot.sessions.find(
    (item) => item.scheduleId === occurrence.scheduleId && item.dateKey === occurrence.dateKey,
  )
  const canProjectExisting = phase === 'activa' && occurrence.status !== 'cancelada'
  const countdownLabel = phase === 'activa' ? 'Cierra en' : phase === 'proxima' ? 'Inicia en' : null

  return (
    <Card
      title="Clase de ahora"
      description="Estado según el horario, calendario y excepciones vigentes."
      action={<Badge tone={meta.tone}>{meta.label}</Badge>}
    >
      <div
        className={
          'relative overflow-hidden rounded-3xl border p-5 shadow-[0_18px_45px_-32px_rgba(15,42,67,0.35)] ' +
          PHASE_SURFACE[phase]
        }
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-14 size-44 rounded-full bg-white/60 blur-2xl"
        />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span
              className={
                'grid size-14 shrink-0 place-items-center rounded-2xl text-white shadow-lg ' +
                PHASE_TILE[phase]
              }
            >
              <CalendarCheck2 className="size-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-base font-extrabold tracking-tight text-[#102A43] sm:text-lg">
                  {occurrence.courseCode} · {occurrence.courseName}
                </p>
                {occurrence.source === 'rescheduled' && <Badge tone="amber">Reprogramada</Badge>}
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/85 px-2.5 py-1 ring-1 ring-slate-200/80">
                  <Clock3 className="size-3.5 text-[#1769AA]" aria-hidden="true" />
                  {formatTime(occurrence.startsAt)} – {formatTime(occurrence.endsAt)}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/85 px-2.5 py-1 ring-1 ring-slate-200/80">
                  <MapPin className="size-3.5 text-[#1769AA]" aria-hidden="true" />
                  {occurrence.classroom || 'Aula por confirmar'}
                </span>
              </div>
              <p className="mt-2.5 text-xs text-slate-500">
                Registro QR hasta {formatTime(effectiveClosesAt)}
                {!session && occurrence.status !== 'cancelada' ? ' · Sesión aún no creada' : ''}
              </p>
              {phase === 'cancelada' && occurrence.cancellationReason && (
                <p className="mt-2 text-xs font-semibold text-rose-700">
                  {occurrence.cancellationReason}
                </p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2.5 sm:min-w-[210px]">
            {countdownLabel ? (
              <div className="rounded-2xl border border-white/80 bg-white/85 px-4 py-3 text-center shadow-sm backdrop-blur">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  {countdownLabel}
                </p>
                <p className="mt-0.5 font-mono text-2xl font-black tabular-nums text-[#102A43]">
                  {formatRemaining(countdownSeconds)}
                </p>
              </div>
            ) : (
              <p className="text-center text-xs font-semibold text-slate-500">
                {phase === 'cancelada'
                  ? 'La clase fue cancelada o no aplica.'
                  : 'La ventana de registro de esta clase terminó.'}
              </p>
            )}
            {canProjectExisting && (
              <button
                type="button"
                onClick={onShowQr}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#1769AA] to-[#2f8bd4] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-900/20 transition hover:-translate-y-0.5 hover:brightness-110 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <QrCode className="size-4" aria-hidden="true" /> Ver QR en vivo
              </button>
            )}
          </div>
        </div>
      </div>
    </Card>
  )
}

export default function TeacherDashboard({
  snapshot,
  teacherName,
  onNavigate,
  onShowQr,
}: {
  snapshot: TeacherPanelSnapshot
  teacherName?: string
  onNavigate: (section: TeacherSection) => void
  onShowQr: () => void
}) {
  const { stats, todayKey } = snapshot
  const weekday = dayOfWeek(todayKey)
  const firstName = teacherName?.trim().split(/\s+/)[0] || 'Docente'
  const todaySessions = snapshot.sessions
    .filter((session) => session.dateKey === todayKey)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const todaySchedules = snapshot.schedules.filter(
    (schedule) => schedule.status === 'activo' && schedule.dayOfWeek === weekday,
  )
  const expected = Math.max(stats.today.expected, 1)
  const rate = Math.max(0, Math.min(100, stats.today.rate))
  const distribution = [
    {
      label: 'Presente',
      value: stats.today.present,
      tone: 'bg-gradient-to-r from-emerald-400 to-teal-500',
    },
    {
      label: 'Tardanza',
      value: stats.today.late,
      tone: 'bg-gradient-to-r from-amber-300 to-orange-400',
    },
    {
      label: 'Ausente',
      value: stats.today.absent,
      tone: 'bg-gradient-to-r from-rose-400 to-red-500',
    },
    {
      label: 'Justificado',
      value: stats.today.justified,
      tone: 'bg-gradient-to-r from-sky-400 to-cyan-500',
    },
  ]

  return (
    <div className="space-y-5">
      {/* Portada docente: saludo, fecha y accesos directos al Monitor QR y reportes. */}
      <DashboardHero
        variant="teacher"
        eyebrow="Panel docente"
        icon={Sparkles}
        title={`Hola, ${firstName}`}
        description={`${formatLongDateKey(todayKey)} · Revisa tus clases, sesiones y asistencia en tiempo real.`}
      >
        <button
          type="button"
          onClick={onShowQr}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#102A43] shadow-lg shadow-blue-950/20 transition hover:-translate-y-0.5 hover:bg-blue-50 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
          <QrCode className="size-4" aria-hidden="true" />
          Abrir Monitor QR
        </button>
        <button
          type="button"
          onClick={() => onNavigate('reportes')}
          className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
        >
          <ClipboardCheck className="size-4" aria-hidden="true" />
          Ver reportes
        </button>
      </DashboardHero>

      {snapshot.courses.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="Aún no tienes cursos asignados"
          message="Cuando un administrador cree un curso y te asigne como docente, aparecerá aquí junto con sus estudiantes y horarios."
        />
      )}

      <CurrentClassCard snapshot={snapshot} onShowQr={onShowQr} />

      {/* Indicadores del periodo y del día. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Cursos asignados"
          value={stats.courses}
          hint={`${stats.closedSessions} sesiones cerradas`}
          icon={BookOpen}
          tone="blue"
        />
        <StatCard
          label="Estudiantes"
          value={stats.students}
          hint="Matrículas activas en tus cursos"
          icon={Users}
          tone="green"
        />
        <StatCard
          label="Sesiones realizadas"
          value={stats.sessions}
          hint={`${stats.todaySessions} programadas para hoy`}
          icon={CalendarCheck2}
          tone="amber"
        />
        <StatCard
          label="Asistencia de hoy"
          value={stats.today.recorded}
          hint={`${stats.today.rate}% de ${stats.today.expected} esperados`}
          icon={ClipboardCheck}
          tone={stats.today.rate >= 70 ? 'green' : 'red'}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {/* Sesiones preparadas para hoy con sus conteos y acceso al monitor QR. */}
        <Card
          title="Sesiones de hoy"
          description={`${formatLongDateKey(todayKey)} · ${DAY_NAMES[weekday] ?? ''}`}
          action={
            <button
              type="button"
              onClick={() => onNavigate('asistencia')}
              className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#1769AA] transition hover:bg-blue-100"
            >
              Ver asistencia <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          }
        >
          {todaySessions.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Sin sesiones registradas hoy"
              message="Las sesiones se preparan y cierran automáticamente según tus horarios. Si aún no aparece ninguna, revisa que tu horario esté vigente."
            >
              <button
                type="button"
                onClick={() => onNavigate('horarios')}
                className="rounded-xl bg-gradient-to-r from-[#1769AA] to-[#2f8bd4] px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-blue-900/20 transition hover:brightness-110"
              >
                Ver horarios
              </button>
            </EmptyState>
          ) : (
            <ul className="space-y-2.5">
              {todaySessions.map((session) => (
                <li
                  key={session.id}
                  className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition hover:border-blue-200 hover:bg-white hover:shadow-sm"
                >
                  <span className="grid min-w-[76px] shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#102A43] to-[#1b4268] px-3 py-2 text-white shadow-sm">
                    <span className="font-mono text-xs font-bold leading-none">
                      {formatTime(session.startsAt)}
                    </span>
                    <span className="mt-1 text-[10px] font-semibold text-blue-200/75">
                      hasta {formatTime(session.closesAt)}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-[#102A43]">
                      {session.courseCode} · {session.courseName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <Clock3 className="size-3.5" aria-hidden="true" />{' '}
                      {formatTime(session.startsAt)} – {formatTime(session.closesAt)}
                    </p>
                  </div>
                  <Badge tone={session.status === 'cerrada' ? 'slate' : 'green'}>
                    {session.status === 'cerrada' ? 'Cerrada' : 'Activa'}
                  </Badge>
                  <div className="flex gap-1.5">
                    <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-100">
                      {session.present} P
                    </span>
                    <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-700 ring-1 ring-amber-100">
                      {session.late} T
                    </span>
                    <span className="rounded-lg bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700 ring-1 ring-rose-100">
                      {session.absent + session.pending} A
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onShowQr}
                    className="grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm transition hover:border-blue-200 hover:text-[#1769AA]"
                    aria-label={`Ver monitor QR de ${session.courseName}`}
                  >
                    <QrCode className="size-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Distribución de la asistencia de hoy con un anillo de progreso. */}
        <Card title="Distribución de hoy" description="Asistencia registrada en tus sesiones">
          <div className="mb-5 flex flex-wrap items-center justify-around gap-5">
            <div
              className="relative grid size-32 shrink-0 place-items-center rounded-full p-2.5 shadow-sm"
              style={{
                background: `conic-gradient(#10b981 0% ${rate}%, #e2e8f0 ${rate}% 100%)`,
              }}
            >
              <div className="grid size-full place-items-center rounded-full bg-white shadow-inner">
                <div className="text-center">
                  <p className="text-3xl font-black tabular-nums tracking-tight text-[#102A43]">
                    {stats.today.rate}%
                  </p>
                  <p className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-slate-500">
                    asistencia efectiva
                  </p>
                </div>
              </div>
            </div>
            <div className="min-w-[170px] flex-1 space-y-3">
              {distribution.map((item) => (
                <div key={item.label}>
                  <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                    <span>{item.label}</span>
                    <span className="tabular-nums">{item.value}</span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100 ring-1 ring-slate-200/60">
                    <div
                      className={'h-full rounded-full ' + item.tone}
                      style={{ width: `${Math.min(100, (item.value / expected) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Metric label="Esperados" value={stats.today.expected} tone="blue" />
            <Metric label="Sin registro" value={stats.today.pending} tone="amber" />
          </div>
          <p className="mt-4 flex items-start gap-2 rounded-2xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500">
            <TrendingUp className="mt-0.5 size-4 shrink-0 text-[#1769AA]" aria-hidden="true" />
            Ausentes incluye a los estudiantes que todavía no registran asistencia en una sesión
            activa.
          </p>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* Bloques semanales que corresponden al día actual. */}
        <Card
          title="Horarios de hoy"
          description={
            todaySchedules.length > 0
              ? `${todaySchedules.length} bloque(s) programados para ${DAY_NAMES[weekday]?.toLowerCase()}`
              : 'Sin bloques programados para hoy'
          }
          action={
            <button
              type="button"
              onClick={() => onNavigate('horarios')}
              className="inline-flex items-center gap-1.5 rounded-full border border-blue-100 bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#1769AA] transition hover:bg-blue-100"
            >
              Ver horarios <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          }
        >
          {todaySchedules.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
              Hoy no tienes clases programadas.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {todaySchedules.map((schedule) => (
                <li
                  key={schedule.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-slate-50/60 px-4 py-3 transition hover:border-blue-200 hover:bg-white"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 text-[#1769AA]">
                      <BookOpen className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[#102A43]">
                        {schedule.courseCode}
                      </p>
                      <p className="truncate text-xs text-slate-500">{schedule.courseName}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-extrabold tabular-nums text-[#102A43]">
                      {schedule.startTime} – {schedule.endTime}
                    </p>
                    <p className="flex items-center justify-end gap-1 text-xs text-slate-500">
                      <MapPin className="size-3" aria-hidden="true" />
                      {schedule.classroom || 'Sin aula'}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Resumen tabular de matrícula y sesiones por curso. */}
        <Card title="Resumen por curso" description="Matrícula y sesiones del periodo">
          {snapshot.courses.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500">
              Sin cursos registrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[440px] text-left text-sm">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th className="pb-3 pr-3 font-bold">Curso</th>
                    <th className="pb-3 pr-3 font-bold">Estudiantes</th>
                    <th className="pb-3 pr-3 font-bold">Sesiones</th>
                    <th className="pb-3 font-bold">Última</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.courses.map((course) => (
                    <tr key={course.id} className="transition hover:bg-blue-50/30">
                      <td className="py-3 pr-3">
                        <span className="font-bold text-[#102A43]">{course.code}</span>
                        <span className="block text-xs text-slate-500">{course.name}</span>
                      </td>
                      <td className="py-3 pr-3 font-semibold tabular-nums text-slate-700">
                        {course.studentCount}
                      </td>
                      <td className="py-3 pr-3 font-semibold tabular-nums text-slate-700">
                        {course.sessionCount}
                      </td>
                      <td className="py-3 text-xs text-slate-500">
                        {course.lastSessionDate ? formatDateKey(course.lastSessionDate) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      <div className="relative overflow-hidden rounded-3xl border border-blue-100 bg-gradient-to-r from-blue-50 via-white to-sky-50 px-5 py-4 text-sm text-slate-600 shadow-sm">
        <div className="relative flex items-start gap-3 sm:items-center">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-white text-[#1769AA] shadow-sm ring-1 ring-blue-100">
            <ShieldCheck className="size-5" aria-hidden="true" />
          </span>
          <p className="leading-6">
            Tu panel prioriza cursos, listas de asistencia y reportes. Las sesiones y la ventana QR
            se calculan en el servidor según tus horarios; no necesitas abrir sesiones manualmente.
          </p>
        </div>
      </div>
    </div>
  )
}
