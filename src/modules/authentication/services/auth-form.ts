export type AuthState = { error?: string; message?: string }
export type AuthAction = (previous: AuthState, data: FormData) => Promise<AuthState>

export const unavailableAuthAction: AuthAction = async () => ({
  error: 'La autenticación todavía no está habilitada.',
})
