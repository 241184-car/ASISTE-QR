import type { CollectionConfig } from 'payload'
import { adminOnly, signedIn } from '@/backend/access/app-access'

export const Schedules: CollectionConfig = {
  slug: 'horarios',
  labels: { singular: 'Horario', plural: 'Horarios' },
  admin: { group: 'Gestión académica', useAsTitle: 'classroom' },
  access: { create: adminOnly, read: signedIn, update: adminOnly, delete: adminOnly },
  fields: [
    {
      name: 'course',
      label: 'Curso',
      type: 'relationship',
      relationTo: 'cursos',
      required: true,
      index: true,
    },
    {
      name: 'teacher',
      label: 'Docente',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      filterOptions: { role: { equals: 'docente' } },
    },
    {
      name: 'day',
      label: 'Día',
      type: 'select',
      required: true,
      options: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'],
    },
    { name: 'startTime', label: 'Hora de inicio', type: 'text', required: true },
    { name: 'endTime', label: 'Hora de finalización', type: 'text', required: true },
    { name: 'classroom', label: 'Aula', type: 'text', required: true },
    { name: 'academicPeriod', label: 'Periodo académico', type: 'text', required: true },
    { name: 'automatic', label: 'Automatización activa', type: 'checkbox', defaultValue: true },
    { name: 'validFrom', label: 'Vigente desde', type: 'date' },
    { name: 'validUntil', label: 'Vigente hasta', type: 'date' },
  ],
}
