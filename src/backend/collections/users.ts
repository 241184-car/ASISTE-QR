import type { CollectionConfig } from 'payload'
import { adminOnly, appUserOrAdmin, isAppAdmin, isCmsAdmin } from '@/backend/access/app-access'

export const Users: CollectionConfig = {
  slug: 'users',
  endpoints: [
    {
      path: '/first-register',
      method: 'post',
      handler: () => new Response(null, { status: 403 }),
    },
  ],
  auth: {
    tokenExpiration: 60 * 60 * 8,
    forgotPassword: {
      generateEmailHTML: ({ token, req } = {}) => {
        const serverURL = req?.payload.config.serverURL
        if (!serverURL || !token) return ''
        const url = new URL('/recuperar/' + encodeURIComponent(token), serverURL)
        return (
          '<p>Para recuperar tu acceso a ASISTE QR, abre este enlace:</p><a href="' +
          url.href +
          '">Restablecer contraseña</a>'
        )
      },
    },
    maxLoginAttempts: 8,
    lockTime: 15 * 60 * 1000,
    // The managed preview currently resolves independent app JWTs more reliably
    // without Payload's database-backed session sub-check. JWT expiry and the
    // isolated HTTP-only cookie still bound the app session.
    useSessions: false,
  },
  admin: {
    group: 'Seguridad',
    useAsTitle: 'fullName',
  },
  access: {
    create: adminOnly,
    read: appUserOrAdmin,
    update: appUserOrAdmin,
    delete: adminOnly,
    admin: ({ req }) => isCmsAdmin(req.user),
  },
  hooks: {
    afterLogin: [
      async ({ user, req }) => {
        await req.payload.create({
          collection: 'auditoria',
          overrideAccess: true,
          req,
          data: {
            actor: user.id,
            action: 'INICIO_SESION',
            resource: 'users',
            resourceId: String(user.id),
          },
        })
        return user
      },
    ],
  },
  fields: [
    { name: 'fullName', label: 'Nombre completo', type: 'text', required: true },
    {
      name: 'role',
      label: 'Rol',
      type: 'select',
      required: true,
      defaultValue: 'estudiante',
      saveToJWT: true,
      options: [
        { label: 'Administrador general', value: 'administrador' },
        { label: 'Docente', value: 'docente' },
        { label: 'Estudiante', value: 'estudiante' },
      ],
      access: {
        update: ({ req }) => isCmsAdmin(req.user) || isAppAdmin(req.user),
      },
    },
    {
      name: 'status',
      label: 'Estado',
      type: 'select',
      defaultValue: 'activo',
      required: true,
      options: [
        { label: 'Activo', value: 'activo' },
        { label: 'Inactivo', value: 'inactivo' },
        { label: 'Suspendido', value: 'suspendido' },
      ],
    },
    { name: 'lastAccess', label: 'Último acceso', type: 'date' },
  ],
}
