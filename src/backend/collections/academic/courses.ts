import type { CollectionConfig } from 'payload'
import { adminOnly, signedIn, staffOnly } from '@/backend/access/app-access'
import { activeStatus } from '@/backend/collections/shared/fields'

export const Courses: CollectionConfig = {
  slug: 'cursos',
  labels: { singular: 'Curso', plural: 'Cursos' },
  admin: { group: 'Gestión académica', useAsTitle: 'name' },
  access: {
    create: adminOnly,
    read: signedIn,
    update: staffOnly,
    delete: adminOnly,
  },
  fields: [
    { name: 'code', label: 'Código', type: 'text', required: true, unique: true, index: true },
    { name: 'name', label: 'Nombre', type: 'text', required: true },
    { name: 'description', label: 'Descripción', type: 'textarea' },
    {
      name: 'teacher',
      label: 'Docente responsable',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      filterOptions: { role: { equals: 'docente' } },
    },
    { name: 'academicPeriod', label: 'Periodo académico', type: 'text', required: true },
    { name: 'cycle', label: 'Ciclo', type: 'number', min: 1, max: 10, required: true },
    { name: 'section', label: 'Sección', type: 'text', required: true },
    activeStatus,
  ],
}
