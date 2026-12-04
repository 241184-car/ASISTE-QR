import type { CollectionConfig } from 'payload'
import { adminOnly, identity, isCmsAdmin, isStaff, staffOnly } from '@/backend/access/app-access'

export const Attendances: CollectionConfig = {
  slug: 'asistencias',
  labels: { singular: 'Asistencia', plural: 'Asistencias' },
  admin: { group: 'Asistencia', useAsTitle: 'validationId' },
  access: {
    create: ({ req }) => {
      const current = identity(req.user)
      return current?.collection === 'users' || isCmsAdmin(current)
    },
    read: ({ req }) => {
      const current = identity(req.user)
      if (isStaff(current)) return true
      if (current?.collection !== 'users') return false
      return { student: { equals: current.id } }
    },
    update: staffOnly,
    delete: adminOnly,
  },
  hooks: {
    beforeValidate: [
      ({ data }) => {
        if (data?.student && data?.session) {
          data.key = `${data.student}:${data.session}`
        }
        return data
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, operation, req }) => {
        if (operation !== 'update' || req.context?.skipAttendanceAudit) return doc
        if (previousDoc?.attendanceStatus === doc.attendanceStatus) return doc
        await req.payload.create({
          collection: 'auditoria',
          overrideAccess: true,
          req,
          data: {
            actor: req.user?.collection === 'users' ? req.user.id : undefined,
            action: 'ASISTENCIA_CORREGIDA',
            resource: 'asistencias',
            resourceId: String(doc.id),
            details: {
              before: previousDoc?.attendanceStatus,
              after: doc.attendanceStatus,
            },
          },
        })
        return doc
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
    },
    {
      name: 'session',
      label: 'Sesión',
      type: 'relationship',
      relationTo: 'sesiones',
      required: true,
      index: true,
    },
    { name: 'registeredAt', label: 'Hora del servidor', type: 'date', required: true, index: true },
    {
      name: 'attendanceStatus',
      label: 'Estado',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'Presente', value: 'presente' },
        { label: 'Tardanza', value: 'tardanza' },
        { label: 'Ausente', value: 'ausente' },
        { label: 'Justificado', value: 'justificado' },
      ],
    },
    {
      name: 'validationId',
      label: 'Identificador de validación',
      type: 'text',
      required: true,
      unique: true,
    },
    {
      name: 'technical',
      label: 'Información técnica',
      type: 'json',
      access: { read: ({ req }) => isStaff(req.user), update: () => false },
    },
  ],
}
