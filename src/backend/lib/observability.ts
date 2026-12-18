import 'server-only'

export type ServerErrorContext = Record<string, unknown>

function describeCause(cause: unknown): unknown {
  if (cause instanceof Error) {
    return { name: cause.name, message: cause.message, stack: cause.stack }
  }
  return cause === undefined ? undefined : cause
}

/**
 * Registra un error del servidor con mensaje, stack y causa para que quede
 * visible en los runtime logs (Vercel) antes de responder un 500. No debe
 * recibir secretos, tokens ni claves privadas en `context`.
 */
export function logServerError(
  scope: string,
  error: unknown,
  context: ServerErrorContext = {},
): void {
  const normalized = error instanceof Error ? error : new Error(String(error))
  const payload: Record<string, unknown> = {
    ...context,
    name: normalized.name,
    message: normalized.message,
    stack: normalized.stack,
  }
  const cause = describeCause((normalized as Error & { cause?: unknown }).cause)
  if (cause !== undefined) payload.cause = cause
  console.error(`[${scope}] ${normalized.message}`, payload)
}
