import { CheckCircle2, Clock3, QrCode, ShieldCheck, Sparkles, UserCheck } from 'lucide-react'
import LoginForm from '@/frontend/modules/authentication/components/login-form'

/**
 * Pantalla de acceso a ASISTE QR.
 *
 * La pantalla se divide en dos zonas para hacerla más interesante sin perder claridad:
 * 1. Panel de presentación (izquierda en escritorio): identidad UNAMBA, propuesta de valor
 *    y una animación de escaneo QR construida con CSS y SVG (sin imágenes externas).
 * 2. Panel de acceso (derecha): tarjeta blanca con el formulario, destacada sobre el fondo azul.
 *
 * En móvil y tablet pequeño el panel izquierdo se oculta y el formulario conserva una cabecera
 * de marca compacta, de modo que la pantalla nunca se vea "vacía" en ningún ancho.
 */

const QR_SIZE = 21

/** Reserva las zonas de los tres marcadores de posición del QR decorativo. */
function isReservedQrCell(x: number, y: number) {
  const inTopLeft = x <= 7 && y <= 7
  const inTopRight = x >= 13 && y <= 7
  const inBottomLeft = x <= 7 && y >= 13
  return inTopLeft || inTopRight || inBottomLeft
}

/**
 * Patrón determinista para las celdas del QR decorativo.
 * Usa una fórmula sencilla en lugar de Math.random() para evitar diferencias entre renders.
 */
function isActiveQrModule(x: number, y: number) {
  if (isReservedQrCell(x, y)) return false
  return (x * 37 + y * 17 + x * y * 11) % 7 < 3
}

const qrModules: Array<{ x: number; y: number }> = []
for (let y = 0; y < QR_SIZE; y += 1) {
  for (let x = 0; x < QR_SIZE; x += 1) {
    if (isActiveQrModule(x, y)) qrModules.push({ x, y })
  }
}

/** Marcador de posición del QR (cuadrado azul con anillo blanco). */
function FinderPattern({ x, y }: { x: number; y: number }) {
  return (
    <g>
      <rect x={x} y={y} width={7} height={7} rx={1} fill="#102A43" />
      <rect x={x + 1} y={y + 1} width={5} height={5} rx={0.6} fill="#FFFFFF" />
      <rect x={x + 2} y={y + 2} width={3} height={3} rx={0.4} fill="#1769AA" />
    </g>
  )
}

/** QR decorativo con línea de escaneo animada y tarjetas flotantes de estado. */
function QrScannerVisual() {
  return (
    <div className="relative mx-auto w-fit" aria-hidden="true">
      <div className="absolute -inset-8 -z-10 rounded-[2.5rem] bg-sky-400/20 blur-3xl" />

      <div className="relative rounded-[1.75rem] border border-white/15 bg-white/10 p-3 shadow-[0_28px_70px_-24px_rgba(2,12,27,0.9)] backdrop-blur-md">
        <div className="relative size-48 overflow-hidden rounded-2xl bg-white p-3 sm:size-52 xl:size-64">
          <svg viewBox="0 0 21 21" className="size-full" aria-hidden="true">
            {qrModules.map(({ x, y }) => (
              <rect
                key={`${x}-${y}`}
                x={x + 0.12}
                y={y + 0.12}
                width={0.76}
                height={0.76}
                rx={0.16}
                fill="#102A43"
              />
            ))}
            <FinderPattern x={0} y={0} />
            <FinderPattern x={14} y={0} />
            <FinderPattern x={0} y={14} />
          </svg>
          <div className="login-scan-line" />
        </div>
      </div>

      {/* Indicador flotante: simula una asistencia registrada en tiempo real. */}
      <div className="login-float absolute -right-3 top-4 flex items-center gap-2.5 rounded-2xl border border-white/20 bg-[#0b2239]/90 px-3 py-2.5 shadow-xl shadow-blue-950/40 backdrop-blur-md">
        <span className="relative flex size-2.5 shrink-0">
          <span className="login-pulse-dot absolute inline-flex size-full rounded-full bg-emerald-400" />
          <span className="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
        </span>
        <div>
          <p className="text-[10px] font-bold leading-none text-white">Sesión activa</p>
          <p className="mt-1 text-[9px] leading-none text-blue-100/70">Registro en tiempo real</p>
        </div>
      </div>

      {/* Indicador flotante: refuerza la idea de verificación automática. */}
      <div className="login-float-delayed absolute -left-4 bottom-5 flex items-center gap-2.5 rounded-2xl border border-white/20 bg-white/95 px-3 py-2.5 text-[#102A43] shadow-xl shadow-blue-950/40 backdrop-blur-md">
        <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
        <div>
          <p className="text-[10px] font-bold leading-none">Asistencia verificada</p>
          <p className="mt-1 text-[9px] leading-none text-slate-500">QR dinámico protegido</p>
        </div>
      </div>
    </div>
  )
}

const highlights = [
  { icon: QrCode, value: 'QR', label: 'Dinámico y seguro' },
  { icon: UserCheck, value: '3 roles', label: 'Acceso por perfil' },
  { icon: Clock3, value: '24/7', label: 'Sesiones automáticas' },
]

export default function LoginPage() {
  return (
    <main className="login-shell relative isolate min-h-screen overflow-hidden text-white">
      {/* Capas decorativas: grilla tenue + halos de luz. No afectan la interacción. */}
      <div aria-hidden="true" className="login-grid-overlay absolute inset-0 -z-10" />
      <div
        aria-hidden="true"
        className="absolute -left-24 top-1/4 -z-10 size-80 rounded-full bg-[#1769AA]/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="absolute -right-24 bottom-10 -z-10 size-96 rounded-full bg-sky-500/15 blur-3xl"
      />

      <div className="relative mx-auto grid min-h-screen w-full max-w-[1440px] md:grid-cols-[1.05fr_0.95fr]">
        {/* Panel de presentación: visible desde tablet/escritorio. */}
        <section className="relative hidden flex-col justify-between gap-8 px-8 py-10 md:flex lg:px-14 lg:py-12">
          <header className="flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-[#2f8bd4] to-[#1769AA] text-sm font-black text-white shadow-lg shadow-blue-950/40 ring-1 ring-white/20">
              AQ
            </div>
            <div>
              <p className="text-lg font-extrabold tracking-tight">
                ASISTE <span className="text-sky-300">QR</span>
              </p>
              <p className="text-[9px] font-semibold uppercase tracking-[0.18em] text-blue-200/70 xl:text-[10px]">
                Universidad Nacional Micaela Bastidas
              </p>
            </div>
          </header>

          <div className="space-y-6">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-blue-100 backdrop-blur">
                <Sparkles className="size-3.5 text-sky-300" />
                Tecnología para la educación
              </span>
              <h2 className="mt-4 max-w-lg text-4xl font-extrabold leading-[1.06] tracking-tight xl:text-5xl">
                La asistencia académica,{' '}
                <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-blue-200 bg-clip-text text-transparent">
                  simple y segura.
                </span>
              </h2>
              <p className="mt-4 max-w-md text-sm leading-6 text-blue-100/75 xl:text-base xl:leading-7">
                Sesiones automatizadas, códigos QR dinámicos y reportes confiables para toda la
                comunidad universitaria.
              </p>
            </div>

            <QrScannerVisual />
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {highlights.map((item) => {
                const Icon = item.icon
                return (
                  <div
                    key={item.value}
                    className="rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm"
                  >
                    <Icon className="mb-2 size-4 text-sky-300" />
                    <p className="text-base font-extrabold leading-none">{item.value}</p>
                    <p className="mt-1.5 text-[10px] leading-4 text-blue-100/65">{item.label}</p>
                  </div>
                )
              })}
            </div>
            <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-blue-200/50">
              Facultad de Ingeniería · UNAMBA
            </p>
          </div>
        </section>

        {/* Panel de acceso: cabecera compacta en móvil + tarjeta del formulario. */}
        <section className="relative flex min-h-screen items-center justify-center px-4 py-8 sm:px-8 md:py-12 lg:px-12">
          <div className="w-full max-w-[440px]">
            <header className="mb-6 flex items-center justify-between text-white md:hidden">
              <div className="flex items-center gap-3">
                <div className="grid size-11 place-items-center rounded-2xl bg-white text-sm font-black text-[#0b2239] shadow-lg shadow-blue-950/40">
                  AQ
                </div>
                <div>
                  <p className="text-lg font-extrabold tracking-tight">
                    ASISTE <span className="text-sky-300">QR</span>
                  </p>
                  <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-blue-200/75">
                    Universidad Nacional Micaela Bastidas
                  </p>
                </div>
              </div>
              <ShieldCheck className="hidden size-5 shrink-0 text-sky-300 sm:block" />
            </header>

            <LoginForm />

            <p className="mt-5 text-center text-[10px] font-medium uppercase tracking-[0.16em] text-blue-200/55 md:hidden">
              Plataforma académica · UNAMBA
            </p>
          </div>
        </section>
      </div>
    </main>
  )
}
