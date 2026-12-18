import { normalizeText, repairUtf8Text } from '@/shared/text/utf8'

/**
 * Departamentos académicos canónicos para el registro docente.
 *
 * El selector de la interfaz solo ofrece estos valores y el servidor vuelve a
 * normalizar la entrada (mayúsculas, tildes, mojibake y espacios) antes de
 * guardarla, evitando variantes como "INGENIERIA" o "Ingenier??a".
 */
export const TEACHER_DEPARTMENTS = [
  'Ingeniería de Sistemas',
  'Ingeniería Informática y de Sistemas',
  'Ingeniería Civil',
  'Ingeniería de Minas',
  'Ingeniería Agroindustrial',
  'Ingeniería Electrónica',
  'Arquitectura',
  'Ciencias Básicas',
  'Ciencias Contables y Financieras',
  'Ciencias Administrativas',
  'Derecho y Ciencias Políticas',
  'Ciencias de la Educación',
  'Ciencias de la Salud',
  'Educación',
] as const

export type TeacherDepartment = (typeof TEACHER_DEPARTMENTS)[number]

function fold(value: string): string {
  return repairUtf8Text(value)
    .replace(/\uFFFD+/g, '?')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9?]+/g, ' ')
    .trim()
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function wildcardPattern(key: string): RegExp {
  const pieces = key.split(/(\?+)/)
  const pattern = pieces
    .map((piece) => (piece.startsWith('?') ? '[a-z]+' : escapeRegex(piece)))
    .join('')
  return new RegExp('^' + pattern + '$')
}

const DEPARTMENT_ALIASES: Readonly<Record<string, TeacherDepartment>> = {
  sistemas: 'Ingeniería de Sistemas',
  'ingenieria informatica': 'Ingeniería Informática y de Sistemas',
}

const DEPARTMENT_KEYS = TEACHER_DEPARTMENTS.map((department) => ({
  canonical: department,
  key: fold(department),
}))

/**
 * Devuelve el departamento canónico o `null` si el valor no pertenece a la
 * lista cerrada. Acepta variantes de caja, tildes, espacios y texto dañado.
 */
export function resolveTeacherDepartment(value: unknown): TeacherDepartment | null {
  if (typeof value !== 'string') return null
  const cleaned = normalizeText(value)
  if (!cleaned) return null
  const key = fold(cleaned)
  if (!key) return null

  const alias = DEPARTMENT_ALIASES[key]
  if (alias) return alias

  for (const entry of DEPARTMENT_KEYS) {
    if (entry.key === key) return entry.canonical
  }

  if (key.includes('?')) {
    const pattern = wildcardPattern(key)
    for (const entry of DEPARTMENT_KEYS) {
      if (pattern.test(entry.key)) return entry.canonical
    }
  }

  return null
}

/**
 * Texto legible para departamentos: corrige UTF-8 y, si coincide con un
 * departamento conocido (incluido un valor legado dañado), usa su forma canónica.
 */
export function displayTeacherDepartment(value: unknown): string {
  if (typeof value !== 'string') return ''
  return resolveTeacherDepartment(value) ?? normalizeText(value)
}
