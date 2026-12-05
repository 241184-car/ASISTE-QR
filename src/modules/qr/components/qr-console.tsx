'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Clock3, QrCode, RefreshCw, ShieldCheck, StopCircle } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { DemoStartMode } from '@/shared/attendance/rules'

type QrResult = { ok: true; token: string; expiresAt: string; message: string }
type Failure = { ok: false; message: string }

export type QrOperations = {
  startDemoSession: (
    input: Settings & { courseId: string; mode: DemoStartMode },
  ) => Promise<
    | Failure
    | (QrResult & {
        sessionId: string
        title: string
        courseName: string
        registrationClosesAt: string
        presentUntil: string
      })
  >
  rotateQrToken: (sessionId: string, force?: boolean) => Promise<Failure | QrResult>
  closeSessionNow: (sessionId: string) => Promise<{ ok: boolean; message: string }>
}

export type QrData = {
  token: string
  expiresAt: string
  session: {
    id: string
    title: string
    course: string
    registrationClosesAt: string
    presentUntil: string
    counts: { present: number; late: number; absent: number }
  } | null
} | null

type CourseOption = {
  id: string
  code: string
  name: string
}

type Settings = {
  presentMinutes: number
  lateMinutes: number
  qrLifetimeSeconds: number
}

const pad = (value: number) => String(value).padStart(2, '0')

const formatClock = (milliseconds: number) => {
  if (milliseconds <= 0) return '00:00'
  const total = Math.floor(milliseconds / 1000)
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`
}

export default function QrConsole({
  initialQr,
  courses,
  settings,
  role,
  operations,
}: {
  initialQr: QrData
  courses: CourseOption[]
  settings: Settings
  role: string
  operations: QrOperations
}) {
  const { startDemoSession, rotateQrToken, closeSessionNow } = operations
  const router = useRouter()
  const [qr, setQr] = useState<QrData>(initialQr)
  const [courseId, setCourseId] = useState(courses[0]?.id || '')
  const [mode, setMode] = useState<'ahora' | 'tardanza' | 'cerrado'>('ahora')
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const [pending, startTransition] = useTransition()
  const rotatingRef = useRef(false)
  const rotationBlockedUntilRef = useRef(0)

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (initialQr) setQr(initialQr)
  }, [initialQr])

  const expiresIn = qr ? new Date(qr.expiresAt).getTime() - now : 0
  const closesIn = qr?.session?.registrationClosesAt
    ? new Date(qr.session.registrationClosesAt).getTime() - now
    : 0

  const awaitingSession = !qr?.session?.id || closesIn <= 0
  useEffect(() => {
    if (!awaitingSession) return
    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = window.setInterval(refresh, 15_000)
    return () => window.clearInterval(timer)
  }, [awaitingSession, router])

  useEffect(() => {
    if (!qr?.session?.id || rotatingRef.current) return
    if (closesIn <= 0) return
    if (expiresIn > 0) return
    if (Date.now() < rotationBlockedUntilRef.current) return

    rotatingRef.current = true
    const sessionId = qr.session.id
    void (async () => {
      const result = await rotateQrToken(sessionId, false)
      if (result.ok) {
        setQr((current) =>
          current ? { ...current, token: result.token, expiresAt: result.expiresAt } : current,
        )
        setNotice(result.message)
      } else {
        rotationBlockedUntilRef.current = Date.now() + 10_000
        setNotice(result.message)
      }
    })()
      .catch(() => {
        rotationBlockedUntilRef.current = Date.now() + 5000
        setNotice('No se pudo conectar para renovar el código. Reintentando…')
      })
      .finally(() => {
        rotatingRef.current = false
      })
  }, [closesIn, expiresIn, qr, rotateQrToken])

  const handleStart = () => {
    startTransition(async () => {
      const result = await startDemoSession({
        courseId,
        mode,
        presentMinutes: settings.presentMinutes,
        lateMinutes: settings.lateMinutes,
        qrLifetimeSeconds: settings.qrLifetimeSeconds,
      })
      if (!result.ok) {
        setNotice(result.message)
        return
      }
      setQr({
        token: result.token,
        expiresAt: result.expiresAt,
        session: {
          id: result.sessionId,
          title: result.title,
          course: result.courseName,
          registrationClosesAt: result.registrationClosesAt,
          presentUntil: result.presentUntil,
          counts: { present: 0, late: 0, absent: 0 },
        },
      })
      setNotice(result.message)
      router.refresh()
    })
  }

  const handleRotate = () => {
    if (!qr?.session?.id) return
    startTransition(async () => {
      const result = await rotateQrToken(qr.session!.id)
      if (!result.ok) {
        setNotice(result.message)
        return
      }
      setQr((current) =>
        current ? { ...current, token: result.token, expiresAt: result.expiresAt } : current,
      )
      setNotice(result.message)
    })
  }

  const handleClose = () => {
    if (!qr?.session?.id) return
    startTransition(async () => {
      const result = await closeSessionNow(qr.session!.id)
      setNotice(result.message)
      if (result.ok) {
        setQr(null)
        router.refresh()
      }
    })
  }

  if (!qr) {
    return (
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-blue-50 p-3 text-[#1769AA]">
              <QrCode className="size-6" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#1769AA]">
                Modo demostración
              </p>
              <h2 className="mt-1 text-2xl font-extrabold">Esperando una sesión programada</h2>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                El código aparece automáticamente cuando empieza la clase.
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-500">
                La sesión y la asistencia son registros reales del sistema. Solo el horario de
                inicio se ajusta para mostrar las ventanas de puntualidad sin esperar.
              </p>
            </div>
          </div>

          {courses.length === 0 ? (
            <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-700">
              No tienes cursos asignados. Un administrador debe crear el curso y asignarte como
              docente, o usar el botón de datos DEMO en Configuración.
            </p>
          ) : (
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Curso</span>
                <select
                  value={courseId}
                  onChange={(event) => setCourseId(event.target.value)}
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-[#1769AA]"
                >
                  {courses.map((course) => (
                    <option key={course.id} value={course.id}>
                      {course.code} · {course.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className="mb-2 block text-sm font-semibold">Ventana a demostrar</span>
                <select
                  value={mode}
                  onChange={(event) =>
                    setMode(event.target.value as 'ahora' | 'tardanza' | 'cerrado')
                  }
                  className="h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-sm outline-none focus:border-[#1769AA]"
                >
                  <option value="ahora">Ahora · el estudiante marca PRESENTE</option>
                  <option value="tardanza">
                    Hace {settings.presentMinutes + 1} min · el estudiante marca TARDANZA
                  </option>
                  <option value="cerrado">
                    Hace {settings.presentMinutes + settings.lateMinutes + 1} min · registro CERRADO
                  </option>
                </select>
              </label>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-500 sm:col-span-2">
                <p className="font-semibold text-slate-700">Reglas aplicadas</p>
                <p className="mt-1">
                  Presente: primeros {settings.presentMinutes} min · Tardanza: siguientes{' '}
                  {settings.lateMinutes} min · QR se renueva cada {settings.qrLifetimeSeconds} s.
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={pending || !courseId}
            onClick={handleStart}
            className="mt-6 w-full rounded-xl bg-[#1769AA] px-5 py-3 text-sm font-bold text-white shadow-md hover:bg-[#125b95] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? 'Creando sesión…' : 'Iniciar sesión DEMO y generar QR'}
          </button>
          {notice && (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600">
              {notice}
            </p>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="overflow-hidden rounded-3xl bg-[#102A43] p-6 text-white shadow-2xl sm:p-10">
        <div className="mb-7 flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-blue-300">
              Registro abierto · DEMO
            </p>
            <h2 className="mt-2 text-2xl font-extrabold">{qr.session?.course || 'Sesión'}</h2>
            <p className="mt-1 text-blue-100/60">{qr.session?.title}</p>
          </div>
          <span className="w-fit rounded-full bg-emerald-500/15 px-4 py-2 text-sm font-bold text-emerald-300 ring-1 ring-emerald-400/20">
            QR activo
          </span>
        </div>
        <div className="grid items-center gap-8 md:grid-cols-[auto_1fr]">
          <div className="rounded-2xl bg-white p-5">
            <QRCodeSVG value={qr.token} size={280} level="H" fgColor="#102A43" />
          </div>
          <div>
            <p className="text-sm text-blue-100/60">Expira y se renueva automáticamente</p>
            <p className="mt-2 text-3xl font-extrabold tabular-nums">
              Renovación en {formatClock(expiresIn)}
            </p>
            <p className="mt-3 text-sm font-semibold text-blue-200">
              Registro cierra en {formatClock(closesIn)}
            </p>
            <div className="mt-8 grid grid-cols-3 gap-4">
              <div className="rounded-2xl bg-white/7 p-4">
                <p className="text-3xl font-extrabold">{qr.session?.counts.present || 0}</p>
                <p className="mt-1 text-sm text-blue-100/60">Presentes</p>
              </div>
              <div className="rounded-2xl bg-white/7 p-4">
                <p className="text-3xl font-extrabold">{qr.session?.counts.late || 0}</p>
                <p className="mt-1 text-sm text-blue-100/60">Tardanzas</p>
              </div>
              <div className="rounded-2xl bg-white/7 p-4">
                <p className="text-3xl font-extrabold">{qr.session?.counts.absent || 0}</p>
                <p className="mt-1 text-sm text-blue-100/60">Ausentes</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <button
          type="button"
          disabled={pending}
          onClick={handleRotate}
          className="flex items-center justify-center gap-2 rounded-xl border border-[#1769AA] bg-white px-4 py-3 text-sm font-bold text-[#1769AA] hover:bg-blue-50 disabled:opacity-50"
        >
          <RefreshCw className="size-4" /> Renovar QR ahora
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={handleClose}
          className="flex items-center justify-center gap-2 rounded-xl bg-[#102A43] px-4 py-3 text-sm font-bold text-white hover:bg-[#0b1f33] disabled:opacity-50"
        >
          <StopCircle className="size-4" /> Cerrar y calcular ausencias
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            setQr(null)
            setNotice('')
          }}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          <Clock3 className="size-4" /> Nueva sesión DEMO
        </button>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 p-4 text-sm text-slate-600">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-[#1769AA]" />
        <p>
          {role === 'administrador'
            ? 'Como administrador, la sesión se asigna al docente responsable del curso. '
            : 'Solo puedes operar sesiones de tus propios cursos. '}
          El token se valida únicamente en el servidor y los registros duplicados se rechazan.
        </p>
      </div>

      {notice && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 shadow-sm">
          {notice}
        </p>
      )}
    </div>
  )
}
