'use client'

import { useState } from 'react'
import {
  ArrowRight,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Loader2,
  QrCode,
  TrendingUp,
  Users,
} from 'lucide-react'
import type { TeacherPanelSnapshot, TeacherSection } from '../teacher-data'
import {
  formatRemaining,
  selectCurrentClass,
  type CurrentClassPhase,
} from '../current-class'
import { DAY_NAMES, formatDateKey, formatLongDateKey, formatTime, dayOfWeek } from '../format'
import { Badge, Card, EmptyState, Metric, StatCard, type Tone } from './ui'
import { useServerNow } from './use-server-now'

const PHASE_META: Record<CurrentClassPhase, { label: string; tone: Tone }> = {
  activa: { label: 'En curso', tone: 'green' },
  proxima: { label: 'Próxima', tone: 'blue' },
  finalizada: { label: 'Finalizada', tone: 'slate' },
  cancelada: { label: 'Cancelada', tone: 'red' },
}

function CurrentClassCard({
  snapshot,
  onShowQr,
  onOpenAndShowQr,
}: {
  snapshot: TeacherPanelSnapshot
  onShowQr: (sessionId: string) => void
  onOpenAndShowQr: (scheduleId: string, dateKey: string) => Promise<void>
}) {
  const now = useServerNow(snapshot.now)
  const current = selectCurrentClass(snapshot.occurrences, now)
  const [openingQr, setOpeningQr] = useState(false)

  async function openForQr(scheduleId: string, dateKey: string) {
    setOpeningQr(true)
    try {
      await onOpenAndShowQr(scheduleId, dateKey)
    } finally {
      setOpeningQr(false)
    }
  }

  if (!current) {
    return (
      <Card
        title="Clase de ahora"
        description="Estado según el horario, calendario y excepciones vigentes."
      >
        <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          No tienes clases programadas para hoy.
        </p>
      </Card>
    )
  }

  const { occurrence, phase, countdownSeconds, effectiveClosesAt } = current
  const meta = PHASE_META[phase]
  const session = snapshot.sessions.find(
    (item) => item.scheduleId === occurrence.scheduleId && item.dateKey === occurrence.dateKey,
  )
  const canProjectExisting = session?.status === 'activa' && phase !== 'cancelada'
  const canOpenSession = !session && phase === 'activa' && occurrence.status !== 'cancelada'
  const countdownLabel = phase === 'activa' ? 'Cierra en' : phase === 'proxima' ? 'Inicia en' : null

  return (
    <Card
      title="Clase de ahora"
      description="Estado según el horario, calendario y excepciones vigentes."
      action={<Badge tone={meta.tone}>{meta.label}</Badge>}
    >
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-100 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-extrabold text-[#102A43]">
            {occurrence.courseCode} · {occurrence.courseName}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock3 className="size-3.5" />
              {formatTime(occurrence.startsAt)} – {formatTime(occurrence.endsAt)}
            </span>
            <span>· {occurrence.classroom || 'Aula por confirmar'}</span>
            {occurrence.source === 'rescheduled' && <Badge tone="amber">Reprogramada</Badge>}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Registro QR hasta {formatTime(effectiveClosesAt)}
            {!session && occurrence.status !== 'cancelada' ? ' · Sesión aún no creada' : ''}
          </p>
          {phase === 'cancelada' && occurrence.cancellationReason && (
            <p className="mt-2 text-xs font-semibold text-red-700">
              {occurrence.cancellationReason}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
          {countdownLabel ? (
            <p className="font-mono text-lg font-black tabular-nums text-[#102A43]">
              {countdownLabel} {formatRemaining(countdownSeconds)}
            </p>
          ) : (
            <p className="text-xs font-semibold text-slate-500">
              {phase === 'cancelada'
                ? 'La clase fue cancelada o no aplica.'
                : 'La ventana de registro de esta clase terminó.'}
            </p>
          )}
          {canProjectExisting && session && (
            <button
              type="button"
              onClick={() => onShowQr(session.id)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95]"
            >
              <QrCode className="size-4" /> Proyectar QR
            </button>
          )}
          {canOpenSession && (
            <button
              type="button"
              disabled={openingQr}
              onClick={() => void openForQr(occurrence.scheduleId, occurrence.dateKey)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95] disabled:opacity-60"
            >
              {openingQr ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <QrCode className="size-4" />
              )}
              Abrir sesión y proyectar QR
            </button>
          )}
        </div>
      </div>
    </Card>
  )
}

export default function TeacherDashboard({
  snapshot,
  onNavigate,
  onShowQr,
  onOpenAndShowQr,
}: {
  snapshot: TeacherPanelSnapshot
  onNavigate: (section: TeacherSection) => void
  onShowQr: (sessionId: string) => void
  onOpenAndShowQr: (scheduleId: string, dateKey: string) => Promise<void>
}) {
  const { stats, todayKey } = snapshot
  const weekday = dayOfWeek(todayKey)
  const todaySessions = snapshot.sessions
    .filter((session) => session.dateKey === todayKey)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const todaySchedules = snapshot.schedules.filter(
    (schedule) => schedule.status === 'activo' && schedule.dayOfWeek === weekday,
  )
  const expected = Math.max(stats.today.expected, 1)
  const distribution = [
    { label: 'Presente', value: stats.today.present, tone: 'bg-emerald-500' },
    { label: 'Tardanza', value: stats.today.late, tone: 'bg-amber-400' },
    { label: 'Ausente', value: stats.today.absent, tone: 'bg-red-400' },
    { label: 'Justificado', value: stats.today.justified, tone: 'bg-sky-400' },
  ]

  return (
    <div className="space-y-5">
      {snapshot.courses.length === 0 && (
        <EmptyState
          icon={BookOpen}
          title="Aún no tienes cursos asignados"
          message="Cuando un administrador cree un curso y te asigne como docente, aparecerá aquí junto con sus estudiantes y horarios."
        />
      )}

      <CurrentClassCard
        snapshot={snapshot}
        onShowQr={onShowQr}
        onOpenAndShowQr={onOpenAndShowQr}
      />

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

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card
          title="Sesiones de hoy"
          description={`${formatLongDateKey(todayKey)} · ${DAY_NAMES[weekday] ?? ''}`}
          action={
            <button
              type="button"
              onClick={() => onNavigate('asistencia')}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1769AA] hover:underline"
            >
              Ver asistencia <ArrowRight className="size-4" />
            </button>
          }
        >
          {todaySessions.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Sin sesiones registradas hoy"
              message="Crea una sesión desde el módulo de asistencia cuando inicie tu clase."
            >
              <button
                type="button"
                onClick={() => onNavigate('asistencia')}
                className="rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95]"
              >
                Crear sesión
              </button>
            </EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100">
              {todaySessions.map((session) => (
                <li key={session.id} className="flex flex-wrap items-center gap-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-extrabold text-[#102A43]">
                      {session.courseCode} · {session.courseName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                      <Clock3 className="size-3.5" /> {formatTime(session.startsAt)} –{' '}
                      {formatTime(session.closesAt)}
                    </p>
                  </div>
                  <Badge tone={session.status === 'cerrada' ? 'slate' : 'green'}>
                    {session.status === 'cerrada' ? 'Cerrada' : 'Activa'}
                  </Badge>
                  <div className="flex gap-1.5">
                    <span className="rounded-lg bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-700">
                      {session.present} P
                    </span>
                    <span className="rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-700">
                      {session.late} T
                    </span>
                    <span className="rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-red-700">
                      {session.absent + session.pending} A
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onShowQr(session.id)}
                    className="grid size-9 place-items-center rounded-xl border border-slate-200 text-slate-500 hover:bg-slate-50"
                    aria-label={`Ver código QR de ${session.courseName}`}
                  >
                    <QrCode className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Distribución de hoy" description="Asistencia registrada en tus sesiones">
          <div className="mb-5 flex items-baseline gap-2">
            <span className="text-4xl font-extrabold text-[#102A43]">{stats.today.rate}%</span>
            <span className="text-sm font-semibold text-slate-500">asistencia efectiva</span>
          </div>
          <div className="space-y-3">
            {distribution.map((item) => (
              <div key={item.label}>
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>{item.label}</span>
                  <span className="tabular-nums">{item.value}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={'h-full rounded-full ' + item.tone}
                    style={{ width: `${Math.min(100, (item.value / expected) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2">
            <Metric label="Esperados" value={stats.today.expected} tone="blue" />
            <Metric label="Sin registro" value={stats.today.pending} tone="amber" />
          </div>
          <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-slate-500">
            <TrendingUp className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
            Ausentes incluye a los estudiantes que todavía no registran asistencia en una sesión
            activa.
          </p>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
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
              className="text-sm font-bold text-[#1769AA] hover:underline"
            >
              Ver horarios
            </button>
          }
        >
          {todaySchedules.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Hoy no tienes clases programadas.
            </p>
          ) : (
            <ul className="space-y-2">
              {todaySchedules.map((schedule) => (
                <li
                  key={schedule.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#102A43]">{schedule.courseCode}</p>
                    <p className="text-xs text-slate-500">{schedule.courseName}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-extrabold tabular-nums text-[#102A43]">
                      {schedule.startTime} – {schedule.endTime}
                    </p>
                    <p className="text-xs text-slate-500">{schedule.classroom || 'Sin aula'}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Resumen por curso" description="Matrícula y sesiones del periodo">
          {snapshot.courses.length === 0 ? (
            <p className="rounded-xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
              Sin cursos registrados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="pb-2 pr-3 font-bold">Curso</th>
                    <th className="pb-2 pr-3 font-bold">Estudiantes</th>
                    <th className="pb-2 pr-3 font-bold">Sesiones</th>
                    <th className="pb-2 font-bold">Última</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.courses.map((course) => (
                    <tr key={course.id}>
                      <td className="py-2.5 pr-3">
                        <span className="font-bold text-[#102A43]">{course.code}</span>
                        <span className="block text-xs text-slate-500">{course.name}</span>
                      </td>
                      <td className="py-2.5 pr-3 font-semibold tabular-nums text-slate-700">
                        {course.studentCount}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold tabular-nums text-slate-700">
                        {course.sessionCount}
                      </td>
                      <td className="py-2.5 text-xs text-slate-500">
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

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-5 py-4 text-sm text-slate-600">
        <CheckCircle2 className="size-5 shrink-0 text-[#1769AA]" />
        <p>
          Tus operaciones se validan en el servidor: solo puedes abrir y cerrar sesiones de los
          cursos donde figuras como docente.
        </p>
      </div>
    </div>
  )
}
