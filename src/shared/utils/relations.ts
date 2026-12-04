/**
 * Payload relationships can be returned as an id or as a populated document.
 * These helpers normalise both shapes without assuming the id is numeric.
 */
export function relationId(value: unknown) {
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id: unknown }).id)
  }
  if (value === undefined || value === null || value === '') return ''
  return String(value)
}

export function relationObject<T extends Record<string, unknown>>(value: unknown): T | null {
  if (value && typeof value === 'object' && 'id' in value) return value as T
  return null
}

export function relationLabel(value: unknown, field: string, fallback: string) {
  const object = relationObject<Record<string, unknown>>(value)
  return object ? String(object[field] || fallback) : fallback
}
