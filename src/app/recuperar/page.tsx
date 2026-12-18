import type { Metadata } from 'next'
import ResetPasswordForm from '@/frontend/modules/authentication/components/reset-password-form'

export const metadata: Metadata = {
  title: 'Restablecer contraseña | ASISTE QR',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ oobCode?: string }>
}) {
  const { oobCode } = await searchParams
  return <ResetPasswordForm oobCode={oobCode ?? null} />
}
