import type { CollectionConfig } from 'payload'
import { adminOnly, ownUserRecordOrStaff } from '@/backend/access/app-access'
import { activeStatus } from '@/backend/collections/shared/fields'

export const Teachers: CollectionConfig = {
  slug: 'docentes',
  labels: { singular: 'Docente', plural: 'Docentes' },
  admin: { group: 'Gestión académica', useAsTitle: 'teacherCode' },
  access: {
    create: adminOnly,
    read: ownUserRecordOrStaff(),
    update: ownUserRecordOrStaff(),
    delete: adminOnly,
  },
  fields: [
    {
      name: 'user',
      label: 'Cuenta',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
      index: true,
    },
    {
      name: 'teacherCode',
      label: 'Código docente',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    { name: 'dni', label: 'DNI', type: 'text', required: true, unique: true },
    { name: 'firstNames', label: 'Nombres', type: 'text', required: true },
    { name: 'lastNames', label: 'Apellidos', type: 'text', required: true },
    { name: 'specialty', label: 'Especialidad', type: 'text', required: true },
    { name: 'phone', label: 'Teléfono', type: 'text' },
    activeStatus,
  ],
}
