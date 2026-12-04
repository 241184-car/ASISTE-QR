import type { Access } from 'payload'
import type { AppRole } from '@/shared/types/roles'

type AppIdentity = {
  id: string | number
  collection?: string
  role?: AppRole
}

export const identity = (user: unknown) => user as AppIdentity | null

export const isCmsAdmin = (user: unknown) => identity(user)?.collection === 'admins'

export const isAppAdmin = (user: unknown) => {
  const current = identity(user)
  return current?.collection === 'users' && current.role === 'administrador'
}

export const isStaff = (user: unknown) => {
  const current = identity(user)
  return (
    isCmsAdmin(user) ||
    isAppAdmin(user) ||
    (current?.collection === 'users' && current.role === 'docente')
  )
}

export const adminOnly: Access = ({ req }) => isCmsAdmin(req.user) || isAppAdmin(req.user)

export const staffOnly: Access = ({ req }) => isStaff(req.user)

export const signedIn: Access = ({ req }) =>
  identity(req.user)?.collection === 'users' || isCmsAdmin(req.user)

export const appUserOrAdmin: Access = ({ req }) => {
  const current = identity(req.user)
  if (isCmsAdmin(current) || isAppAdmin(current)) return true
  if (current?.collection !== 'users') return false
  return { id: { equals: current.id } }
}

export const ownUserRecordOrStaff =
  (field = 'user'): Access =>
  ({ req }) => {
    const current = identity(req.user)
    if (isStaff(current)) return true
    if (current?.collection !== 'users') return false
    return { [field]: { equals: current.id } }
  }
