import type { CollectionConfig } from 'payload'
import { adminOnly, signedIn } from '@/backend/access/app-access'

export const CalendarExceptions: CollectionConfig = {
  slug: 'calendario-academico',
  labels: { singular: 'Excepción académica', plural: 'Calendario académico' },
  admin: { group: 'Gestión académica', useAsTitle: 'reason' },
  access: { create: adminOnly, read: signedIn, update: adminOnly, delete: adminOnly },
  fields: [
    { name: 'date', label: 'Fecha', type: 'date', required: true, index: true },
    {
      name: 'kind',
      label: 'Tipo',
      type: 'select',
      required: true,
      options: [
        { label: 'Feriado', value: 'feriado' },
        { label: 'Cancelación', value: 'cancelacion' },
        { label: 'Suspensión', value: 'suspension' },
        { label: 'Cambio de horario', value: 'cambio_horario' },
      ],
    },
    { name: 'reason', label: 'Motivo', type: 'text', required: true },
    { name: 'course', label: 'Curso específico', type: 'relationship', relationTo: 'cursos' },
    {
      name: 'schedule',
      label: 'Horario específico',
      type: 'relationship',
      relationTo: 'horarios',
    },
    { name: 'overrideStartTime', label: 'Nueva hora de inicio', type: 'text' },
    { name: 'overrideEndTime', label: 'Nueva hora de fin', type: 'text' },
    { name: 'active', label: 'Activa', type: 'checkbox', required: true, defaultValue: true },
  ],
}
