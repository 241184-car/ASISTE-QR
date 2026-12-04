import type { CollectionConfig } from 'payload'
import {
  adminOnly,
  identity,
  isStaff,
  ownUserRecordOrStaff,
  staffOnly,
} from '@/backend/access/app-access'

export const Notifications: CollectionConfig = {
  slug: 'notificaciones',
  labels: { singular: 'Notificación', plural: 'Notificaciones' },
  admin: { group: 'Operaciones', useAsTitle: 'title' },
  access: {
    create: staffOnly,
    read: ({ req }) => {
      const current = identity(req.user)
      if (isStaff(current)) return true
      if (current?.collection !== 'users') return false
      return { recipient: { equals: current.id } }
    },
    update: ownUserRecordOrStaff('recipient'),
    delete: adminOnly,
  },
  fields: [
    {
      name: 'recipient',
      label: 'Destinatario',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    { name: 'title', label: 'Título', type: 'text', required: true },
    { name: 'message', label: 'Mensaje', type: 'textarea', required: true },
    {
      name: 'type',
      label: 'Tipo',
      type: 'select',
      required: true,
      defaultValue: 'informacion',
      options: ['informacion', 'exito', 'advertencia', 'alerta'],
    },
    { name: 'read', label: 'Leída', type: 'checkbox', defaultValue: false, index: true },
  ],
}
