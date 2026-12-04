import type { CollectionConfig } from 'payload'
import { adminOnly, ownUserRecordOrStaff, signedIn, staffOnly } from '@/backend/access/app-access'

export const EventRegistrations: CollectionConfig = {
  slug: 'inscripciones-eventos',
  labels: { singular: 'Inscripción', plural: 'Inscripciones a eventos' },
  admin: { group: 'Eventos', useAsTitle: 'key' },
  access: {
    create: signedIn,
    read: ownUserRecordOrStaff('participant'),
    update: staffOnly,
    delete: adminOnly,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data?.event && data?.participant) data.key = `${data.event}:${data.participant}`
        return data
      },
    ],
  },
  fields: [
    {
      name: 'key',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { hidden: true },
    },
    {
      name: 'event',
      label: 'Evento',
      type: 'relationship',
      relationTo: 'eventos',
      required: true,
      index: true,
    },
    {
      name: 'participant',
      label: 'Participante',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
    },
    { name: 'registeredAt', label: 'Inscripción', type: 'date', required: true },
    { name: 'checkedInAt', label: 'Ingreso', type: 'date' },
    {
      name: 'status',
      label: 'Estado',
      type: 'select',
      required: true,
      defaultValue: 'inscrito',
      options: ['inscrito', 'presente', 'ausente'],
    },
  ],
}
