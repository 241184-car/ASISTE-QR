'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react'
import { useAuth } from '@/modules/authentication/components/auth-provider'
import { formatTime } from '@/modules/teacher/format'
import type { QrLocationInput, QrScanResponse } from '@/modules/attendance/attendance-data'
import {
  AttendanceRequestError,
  submitQrScan,
} from '@/modules/attendance/services/attendance-client'
import type { StudentQrSessionView } from '../student-data'

type ScannerState = 'starting' | 'scanning' | 'sending' | 'success' | 'error'

type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>
}

type BarcodeDetectorConstructor = new (options?: {
  formats?: string[]
}) => BarcodeDetectorLike

const QR_TOKEN_PATTERN =
  /^AQ1\.[0-9a-z]{1,12}\.[A-Za-z0-9][A-Za-z0-9_-]{0,127}\.[A-Za-z0-9_-]{43}$/

function readBrowserLocation(): Promise<QrLocationInput | undefined> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(undefined)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30_000 },
    )
  })
}

export function QrScanner({
  session,
  onClose,
  onRegistered,
}: {
  session: StudentQrSessionView
  onClose: () => void
  onRegistered: () => void
}) {
  const { user } = useAuth()
  const [state, setState] = useState<ScannerState>('starting')
  const [error, setError] = useState('')
  const [result, setResult] = useState<QrScanResponse | null>(null)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const controlsRef = useRef<{ stop: () => void } | null>(null)
  const timerRef = useRef<number | null>(null)
  const stateRef = useRef<ScannerState>('starting')

  const stopScanner = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
      timerRef.current = null
    }
    controlsRef.current?.stop()
    controlsRef.current = null
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    const video = videoRef.current
    if (video) {
      video.pause()
      video.srcObject = null
    }
  }, [])

  const handleDetected = useCallback(
    async (raw: string) => {
      if (stateRef.current !== 'scanning') return
      stateRef.current = 'sending'
      setState('sending')
      stopScanner()

      if (!QR_TOKEN_PATTERN.test(raw)) {
        stateRef.current = 'error'
        setState('error')
        setError('El código escaneado no pertenece a ASISTE QR.')
        return
      }

      const location = await readBrowserLocation()

      try {
        if (!user) throw new Error('La sesión no está disponible.')
        const response = await submitQrScan(() => user.getIdToken(), raw, location)
        setResult(response)
        stateRef.current = 'success'
        setState('success')
        onRegistered()
      } catch (reason) {
        stateRef.current = 'error'
        setState('error')
        setError(
          reason instanceof AttendanceRequestError
            ? reason.message
            : 'No se pudo registrar la asistencia. Inténtalo de nuevo.',
        )
      }
    },
    [onRegistered, stopScanner, user],
  )

  const handleDetectedRef = useRef(handleDetected)
  handleDetectedRef.current = handleDetected

  const startScanner = useCallback(async () => {
    stopScanner()
    setResult(null)
    setError('')
    stateRef.current = 'starting'
    setState('starting')

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Este dispositivo no permite usar la cámara.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      streamRef.current = stream
      const video = videoRef.current
      if (!video) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }

      video.srcObject = stream
      await video.play().catch(() => undefined)
      stateRef.current = 'scanning'
      setState('scanning')

      const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor })
        .BarcodeDetector
      if (Detector) {
        const detector = new Detector({ formats: ['qr_code'] })
        const tick = async () => {
          if (stateRef.current !== 'scanning') return
          try {
            const codes = await detector.detect(video)
            if (codes.length > 0 && codes[0].rawValue) {
              void handleDetectedRef.current(codes[0].rawValue)
              return
            }
          } catch {
            // El detector nativo puede fallar en fotogramas sin QR; se reintenta.
          }
          timerRef.current = window.setTimeout(tick, 250)
        }
        timerRef.current = window.setTimeout(tick, 300)
      } else {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const reader = new BrowserMultiFormatReader()
        const controls = await reader.decodeFromStream(stream, video, (detected) => {
          if (detected) void handleDetectedRef.current(detected.getText())
        })
        controlsRef.current = controls
      }
    } catch (reason) {
      stopScanner()
      stateRef.current = 'error'
      setState('error')
      if (reason instanceof DOMException && reason.name === 'NotAllowedError') {
        setError('Permiso de cámara denegado. Habilítalo en el navegador e inténtalo de nuevo.')
      } else if (reason instanceof Error && reason.message) {
        setError(reason.message)
      } else {
        setError('No se pudo abrir la cámara de este dispositivo.')
      }
    }
  }, [stopScanner])

  useEffect(() => {
    void startScanner()
    return () => stopScanner()
  }, [startScanner, stopScanner])

  const statusLabel = result?.alreadyRegistered
    ? 'Asistencia ya registrada'
    : result?.status === 'tardanza'
      ? 'Asistencia registrada con tardanza'
      : 'Asistencia registrada como presente'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Escáner QR de asistencia"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-3 bg-[#102A43] px-5 py-4 text-white">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-blue-300">
              {session.courseCode}
            </p>
            <h2 className="mt-0.5 truncate text-lg font-extrabold">Escanear QR de asistencia</h2>
            <p className="mt-0.5 truncate text-xs text-blue-100/70">{session.courseName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar escáner"
            className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="space-y-4 p-5">
          {(state === 'starting' || state === 'scanning' || state === 'sending') && (
            <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-950">
              <video
                ref={videoRef}
                className="size-full object-cover"
                playsInline
                muted
                aria-label="Vista de la cámara"
              />
              <div className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-white/70 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)]">
                <span className="absolute -top-px left-6 right-6 h-0.5 animate-pulse bg-emerald-400" />
              </div>
              {state === 'starting' && (
                <div className="absolute inset-0 grid place-items-center bg-slate-950/70 text-white">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Loader2 className="size-4 animate-spin" /> Abriendo la cámara…
                  </p>
                </div>
              )}
              {state === 'sending' && (
                <div className="absolute inset-0 grid place-items-center bg-slate-950/80 text-white">
                  <p className="flex items-center gap-2 text-sm font-semibold">
                    <Loader2 className="size-4 animate-spin" /> Validando en el servidor…
                  </p>
                </div>
              )}
            </div>
          )}

          {state === 'scanning' && (
            <p className="flex items-center justify-center gap-2 text-center text-xs font-semibold text-slate-500">
              <Camera className="size-4 text-[#1769AA]" /> Apunta al QR proyectado por tu docente.
            </p>
          )}

          {state === 'success' && result && (
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-5 text-center">
              <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
              <h3 className="mt-2 text-lg font-extrabold text-emerald-900">{statusLabel}</h3>
              <p className="mt-1 text-sm text-emerald-800">{result.message}</p>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-left">
                <div className="rounded-xl bg-white/70 px-3 py-2">
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                    Hora del servidor
                  </dt>
                  <dd className="mt-0.5 font-mono text-sm font-bold text-emerald-900">
                    {formatTime(result.markedAt)}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/70 px-3 py-2">
                  <dt className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                    Estado
                  </dt>
                  <dd className="mt-0.5 text-sm font-bold capitalize text-emerald-900">
                    {result.status}
                  </dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white transition hover:bg-emerald-800"
              >
                <CheckCircle2 className="size-4" /> Listo
              </button>
            </div>
          )}

          {state === 'error' && (
            <div className="rounded-2xl border border-amber-100 bg-amber-50 p-5 text-center">
              <AlertTriangle className="mx-auto size-9 text-amber-600" />
              <h3 className="mt-2 text-base font-extrabold text-amber-900">
                No se pudo registrar
              </h3>
              <p className="mt-1 text-sm leading-6 text-amber-800">{error}</p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => void startScanner()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-amber-700"
                >
                  <RefreshCw className="size-4" /> Reintentar
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-white px-4 py-2.5 text-sm font-bold text-amber-800 transition hover:bg-amber-100"
                >
                  Cerrar
                </button>
              </div>
            </div>
          )}

          <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-[11px] leading-5 text-slate-600">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-[#1769AA]" />
            <p>
              El token se firma y valida en el servidor. La ubicación es opcional: si la rechazas,
              tu asistencia se registra igual salvo que el curso exija geocerca.
            </p>
          </div>
          <p className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-400">
            <MapPin className="size-3.5" />
            {session.classroom || 'Aula por confirmar'} · ventana hasta{' '}
            {formatTime(session.registrationClosesAt)}
          </p>
        </div>
      </div>
    </div>
  )
}
