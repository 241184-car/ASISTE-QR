export const DAY_NAMES = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const

export const SESSION_STATUS_LABELS: Record<string, string> = {
  programada: 'Programada',
  activa: 'Activa',
  cerrada: 'Cerrada',
}

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  presente: 'Presente',
  tardanza: 'Tardanza',
  ausente: 'Ausente',
  justificado: 'Justificado',
  'sin-registro': 'Sin registro',
}

export function formatDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return dateKey
  return new Intl.DateTimeFormat('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date)
}

export function formatLongDateKey(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return dateKey
  return new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date)
}

export function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'America/Lima',
  }).format(date)
}

export function dayOfWeek(dateKey: string): number {
  const date = new Date(`${dateKey}T12:00:00Z`)
  return Number.isNaN(date.getTime()) ? -1 : date.getUTCDay()
}

export function todayKeyLima(): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'America/Lima',
  }).format(new Date())
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'AQ'
  return (words[0][0] + (words[1]?.[0] ?? '')).toUpperCase()
}
