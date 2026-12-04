import type { CollectionConfig } from 'payload'
import { adminOnly } from '@/backend/access/app-access'

export const Audit: CollectionConfig = {
  slug: 'auditoria',
  labels: { singular: 'Evento de auditoría', plural: 'Auditoría' },
  admin: { group: 'Seguridad', useAsTitle: 'action' },
  access: { create: () => false, read: adminOnly, update: () => false, delete: () => false },
  fields: [
    { name: 'actor', label: 'Responsable', type: 'relationship', relationTo: 'users' },
    { name: 'action', label: 'Acción', type: 'text', required: true, index: true },
    { name: 'resource', label: 'Recurso', type: 'text', required: true },
    { name: 'resourceId', label: 'ID del recurso', type: 'text' },
    { name: 'details', label: 'Detalles', type: 'json' },
    { name: 'ip', label: 'IP', type: 'text' },
  ],
}
