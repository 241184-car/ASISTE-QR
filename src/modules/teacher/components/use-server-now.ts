'use client'

import { useEffect, useState } from 'react'

/**
 * Reloj de servidor para cuentas atrás: parte de una marca `serverTime` y avanza
 * con el reloj del cliente, sin depender de que ambos relojes coincidan.
 */
export function useServerNow(serverIso: string | null | undefined): number {
  const [offset, setOffset] = useState(0)
  const [clientNow, setClientNow] = useState(() => Date.now())

  useEffect(() => {
    const server = serverIso ? new Date(serverIso).getTime() : Number.NaN
    if (Number.isFinite(server)) setOffset(server - Date.now())
  }, [serverIso])

  useEffect(() => {
    const timer = window.setInterval(() => setClientNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return clientNow + offset
}
