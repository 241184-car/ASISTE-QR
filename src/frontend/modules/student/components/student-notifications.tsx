'use client'

import { useMemo, useState } from 'react'
import {
  Bell,
  BookOpen,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  Loader2,
  Megaphone,
  SearchX,
} from 'lucide-react'
import type { StudentPanelSnapshot } from '@/shared/contracts/student'
import { runStudentAction, type TokenProvider } from '../services/student-client'
import { formatDateKey, formatTime } from '@/frontend/utils/format'
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  FilterSelect,
  SearchField,
} from '@/frontend/modules/teacher/components/ui'
import { isoDateKey } from './student-ui'

const TYPE_LABELS: Record<string, string> = {
  sistema: 'Comunicado académico',
  curso: 'Aviso de curso',
  asistencia: 'Sesión y asistencia',
}

const TYPE_ICONS = {
  sistema: Megaphone,
  curso: BookOpen,
  asistencia: CalendarCheck2,
} as const

type Notice = { tone: 'ok' | 'error'; message: string }

export function NotificationsSection({
  snapshot,
  token,
  onRefresh,
}: {
  snapshot: StudentPanelSnapshot
  token: TokenProvider
  onRefresh: () => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [state, setState] = useState('')
  const [type, setType] = useState('')
  const [pending, setPending] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return snapshot.notifications.filter((notification) => {
      if (state === 'unread' && notification.read) return false
      if (state === 'read' && !notification.read) return false
      if (type && notification.type !== type) return false
      if (!term) return true
      return [notification.title, notification.body, notification.type]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [query, snapshot.notifications, state, type])

  async function markRead(notificationId: string) {
    setPending(notificationId)
    setNotice(null)
    try {
      const result = await runStudentAction(token, {
        action: 'mark-notification-read',
        notificationId,
      })
      setNotice({ tone: 'ok', message: result.message })
      await onRefresh()
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'No se pudo actualizar la notificación.',
      })
    } finally {
      setPending(null)
    }
  }

  async function markAllRead() {
    setPending('all')
    setNotice(null)
    try {
      const result = await runStudentAction(token, { action: 'mark-all-notifications-read' })
      setNotice({ tone: 'ok', message: result.message })
      await onRefresh()
    } catch (error) {
      setNotice({
        tone: 'error',
        message: error instanceof Error ? error.message : 'No se pudieron actualizar los avisos.',
      })
    } finally {
      setPending(null)
    }
  }

  return (
    <div className="space-y-5">
      <Card
        title="Notificaciones"
        description={`${snapshot.stats.unreadNotifications} sin leer · ${snapshot.notifications.length} en total`}
        action={
          <button
            type="button"
            disabled={pending !== null || snapshot.stats.unreadNotifications === 0}
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#1769AA] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#125b95] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending === 'all' ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CheckCheck className="size-4" />
            )}
            Marcar todas como leídas
          </button>
        }
      >
        <div className="mb-4 flex w-full flex-wrap gap-2">
          <SearchField
            value={query}
            onChange={setQuery}
            label="Buscar notificaciones"
            placeholder="Título o contenido"
          />
          <FilterSelect value={state} onChange={setState} label="Filtrar por estado">
            <option value="">Todas</option>
            <option value="unread">No leídas</option>
            <option value="read">Leídas</option>
          </FilterSelect>
          <FilterSelect value={type} onChange={setType} label="Filtrar por tipo">
            <option value="">Todos los tipos</option>
            <option value="sistema">Comunicados</option>
            <option value="curso">Avisos de curso</option>
            <option value="asistencia">Sesiones y asistencia</option>
          </FilterSelect>
        </div>

        {notice && (
          <div className="mb-4">
            {notice.tone === 'error' ? (
              <ErrorBanner message={notice.message} onRetry={() => setNotice(null)} />
            ) : (
              <p
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700"
              >
                <CheckCircle2 className="size-4 shrink-0" /> {notice.message}
              </p>
            )}
          </div>
        )}

        {snapshot.notifications.length === 0 ? (
          <EmptyState
            icon={Bell}
            title="Sin notificaciones"
            message="Los avisos de tus docentes, los comunicados académicos y las notificaciones de sesiones aparecerán aquí."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Sin notificaciones para los filtros"
            message="Cambia el estado, el tipo o la búsqueda para ampliar el resultado."
          />
        ) : (
          <ul className="space-y-3">
            {filtered.map((notification) => {
              const Icon = TYPE_ICONS[notification.type] ?? Bell
              return (
                <li
                  key={notification.id}
                  className={
                    'rounded-2xl border px-4 py-4 transition ' +
                    (notification.read
                      ? 'border-slate-100 bg-white'
                      : 'border-blue-100 bg-blue-50/40')
                  }
                >
                  <div className="flex flex-wrap items-start gap-3">
                    <span
                      className={
                        'grid size-10 shrink-0 place-items-center rounded-xl ring-1 ' +
                        (notification.read
                          ? 'bg-slate-50 text-slate-400 ring-slate-100'
                          : 'bg-white text-[#1769AA] ring-blue-100')
                      }
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-extrabold text-[#102A43]">
                          {notification.title}
                        </h3>
                        {!notification.read && <Badge tone="blue">Nueva</Badge>}
                      </div>
                      <p className="mt-1 text-sm leading-6 text-slate-600">{notification.body}</p>
                      <p className="mt-1.5 text-[11px] font-semibold text-slate-400">
                        {TYPE_LABELS[notification.type] ?? notification.type} ·{' '}
                        {formatDateKey(isoDateKey(notification.createdAt))} ·{' '}
                        {formatTime(notification.createdAt)}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {notification.read ? (
                        <Badge tone="slate">Leída</Badge>
                      ) : (
                        <button
                          type="button"
                          disabled={pending !== null}
                          onClick={() => void markRead(notification.id)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                        >
                          {pending === notification.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="size-3.5" />
                          )}
                          Marcar leída
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      <p className="flex items-start gap-2 rounded-2xl border border-slate-100 bg-white px-4 py-3 text-xs leading-5 text-slate-600 shadow-sm">
        <Bell className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
        Solo puedes marcar tus propias notificaciones como leídas. La creación y el envío de avisos
        corresponde a docentes y administradores.
      </p>
    </div>
  )
}
