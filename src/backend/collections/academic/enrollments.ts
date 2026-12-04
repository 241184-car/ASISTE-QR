import type { CollectionConfig } from 'payload'
import { adminOnly, identity, isStaff } from '@/backend/access/app-access'
import { activeStatus } from '@/backend/collections/shared/fields'

export const Enrollments: CollectionConfig = {
  slug: 'matriculas',
  labels: { singular: 'Matrícula', plural: 'Matrículas' },
  admin: { group: 'Gestión académica', useAsTitle: 'key' },
  access: {
    create: adminOnly,
    read: ({ req }) => {
      const current = identity(req.user)
      if (isStaff(current)) return true
      if (current?.collection !== 'users') return false
      return { student: { equals: current.id } }
    },
    update: adminOnly,
    delete: adminOnly,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data?.student && data?.course && data?.period) {
          data.key = `${data.student}:${data.course}:${data.period}`
        }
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
      name: 'student',
      label: 'Estudiante',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      filterOptions: { role: { equals: 'estudiante' } },
    },
    {
      name: 'course',
      label: 'Curso',
      type: 'relationship',
      relationTo: 'cursos',
      required: true,
      index: true,
    },
    { name: 'period', label: 'Periodo', type: 'text', required: true },
    { name: 'enrolledAt', label: 'Fecha de matrícula', type: 'date', required: true },
    activeStatus,
  ],
}
