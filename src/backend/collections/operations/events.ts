import type { CollectionConfig } from 'payload'
import { adminOnly, signedIn, staffOnly } from '@/backend/access/app-access'

export const Events: CollectionConfig = {
  slug: 'eventos',
  labels: { singular: 'Evento', plural: 'Eventos universitarios' },
  admin: { group: 'Eventos', useAsTitle: 'name' },
  access: { create: staffOnly, read: signedIn, update: staffOnly, delete: adminOnly },
  fields: [
    { name: 'name', label: 'Nombre', type: 'text', required: true },
    { name: 'description', label: 'Descripción', type: 'textarea' },
    { name: 'startsAt', label: 'Inicio', type: 'date', required: true },
    { name: 'endsAt', label: 'Fin', type: 'date', required: true },
    { name: 'venue', label: 'Lugar', type: 'text', required: true },
    { name: 'capacity', label: 'Aforo', type: 'number', min: 1, required: true },
    {
      name: 'status',
      label: 'Estado',
      type: 'select',
      required: true,
      defaultValue: 'programado',
      options: ['programado', 'activo', 'cerrado', 'cancelado'],
    },
  ],
}
