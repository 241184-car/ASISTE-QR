import type { Metadata } from 'next'
import ResetPasswordForm from '@/frontend/modules/authentication/components/reset-password-form'

export const metadata: Metadata = {
  title: 'Restablecer contraseña | ASISTE QR',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default async function ResetPasswordLegacyPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  return <ResetPasswordForm oobCode={token} />
}
