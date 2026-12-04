import type { CollectionConfig } from 'payload'
import { adminOnly, ownUserRecordOrStaff } from '@/backend/access/app-access'
import { activeStatus } from '@/backend/collections/shared/fields'

export const Students: CollectionConfig = {
  slug: 'estudiantes',
  labels: { singular: 'Estudiante', plural: 'Estudiantes' },
  admin: { group: 'Gestión académica', useAsTitle: 'studentCode' },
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
      name: 'studentCode',
      label: 'Código universitario',
      type: 'text',
      required: true,
      unique: true,
      index: true,
    },
    { name: 'dni', label: 'DNI', type: 'text', required: true, unique: true },
    { name: 'firstNames', label: 'Nombres', type: 'text', required: true },
    { name: 'lastNames', label: 'Apellidos', type: 'text', required: true },
    { name: 'phone', label: 'Teléfono', type: 'text' },
    {
      name: 'school',
      label: 'Escuela profesional',
      type: 'text',
      required: true,
      defaultValue: 'Ingeniería Informática y de Sistemas',
    },
    { name: 'cycle', label: 'Ciclo', type: 'number', min: 1, max: 10, required: true },
    activeStatus,
  ],
}
