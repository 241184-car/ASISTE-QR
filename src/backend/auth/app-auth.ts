import 'server-only'

import config from '@payload-config'
import { jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { getPayload } from 'payload'

const APP_COOKIE = 'app-session'

export const createAppAuth = (collection: 'users') => ({
  async currentUser() {
    const token = (await cookies()).get(APP_COOKIE)?.value
    if (!token) return null

    const payload = await getPayload({ config })
    const authHeaders = new Headers({ Authorization: `JWT ${token}` })
    const { user } = await payload.auth({ headers: authHeaders })
    if (user?.collection === collection) return user

    // Compatibility fallback for the managed Payload 4 beta runtime, whose
    // local auth strategy can fail to resolve a valid app JWT across route
    // bundles. The JWT is still issued and signed by Payload; jose enforces its
    // signature and expiry, then the current role/status are reloaded from DB.
    try {
      const verified = await jwtVerify(token, new TextEncoder().encode(payload.secret), {
        algorithms: ['HS256'],
      })
      if (
        verified.protectedHeader.authVersion !== 1 ||
        verified.payload.collection !== collection ||
        (typeof verified.payload.id !== 'string' && typeof verified.payload.id !== 'number')
      ) {
        return null
      }
      const resolved = await payload.findByID({
        collection,
        id: verified.payload.id,
        overrideAccess: true,
      })
      return Object.assign(resolved, { collection })
    } catch {
      return null
    }
  },

  async login(email: string, password: string) {
    const payload = await getPayload({ config })
    const result = await payload.login({
      collection,
      overrideAccess: false,
      data: { email, password },
    })
    if (!result.token) throw new Error('No fue posible crear la sesión')

    ;(await cookies()).set(APP_COOKIE, result.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 8,
    })

    return result.user
  },

  async logout() {
    ;(await cookies()).delete(APP_COOKIE)
  },
})

export const appAuth = createAppAuth('users')
