import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const SRC = new URL('../src/', import.meta.url)

function normalizeLegacySourceUrl(url) {
  return url
}

function firstExisting(candidates) {
  for (const candidate of candidates) {
    if (existsSync(fileURLToPath(candidate))) return candidate
  }
  return null
}

/**
 * Resuelve el alias `@/` y las importaciones relativas sin extensión que usa
 * TypeScript, para ejecutar los módulos con Node sin un bundler.
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('@/')) {
    const aliasBase = new URL(specifier.slice(2), SRC)
    const base = normalizeLegacySourceUrl(aliasBase)
    const found = firstExisting([base.href, `${base.href}.ts`, `${base.href}/index.ts`])
    if (found) return nextResolve(found, context)
    throw new Error(`No se pudo resolver el alias "${specifier}".`)
  }

  if (specifier.startsWith('.')) {
    const base = normalizeLegacySourceUrl(new URL(specifier, context.parentURL))
    const found = firstExisting([
      base.href,
      `${base.href}.ts`,
      `${base.href}/index.ts`,
    ])
    if (found) return nextResolve(found, context)
  }

  return nextResolve(specifier, context)
}
