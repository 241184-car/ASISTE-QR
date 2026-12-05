import Link from 'next/link'

export default function PanelPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#F3F6F9] px-6">
      <section className="w-full max-w-md rounded-3xl bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-extrabold text-[#102A43]">Panel de ASISTE QR</h1>
        <p className="mt-3 text-slate-600">
          El panel estará disponible cuando se habilite la autenticación.
        </p>
        <Link href="/login" className="mt-6 inline-block font-semibold text-[#1769AA]">
          Volver al inicio de sesión
        </Link>
      </section>
    </main>
  )
}
