import type { CollectionConfig } from 'payload'
import { adminOnly, isStaff, staffOnly } from '@/backend/access/app-access'

export const QRCodes: CollectionConfig = {
  slug: 'codigos-qr',
  labels: { singular: 'Código QR', plural: 'Códigos QR' },
  admin: { group: 'Asistencia', useAsTitle: 'token' },
  access: {
    create: staffOnly,
    read: staffOnly,
    update: staffOnly,
    delete: adminOnly,
  },
  fields: [
    {
      name: 'session',
      label: 'Sesión',
      type: 'relationship',
      relationTo: 'sesiones',
      required: true,
      index: true,
    },
    {
      name: 'token',
      label: 'Token temporal',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      access: {
        read: ({ req }) => isStaff(req.user),
        create: ({ req }) => isStaff(req.user),
        update: () => false,
      },
    },
    { name: 'expiresAt', label: 'Expira', type: 'date', required: true, index: true },
    {
      name: 'active',
      label: 'Activo',
      type: 'checkbox',
      defaultValue: true,
      required: true,
      index: true,
    },
  ],
}
