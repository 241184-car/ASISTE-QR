import type { CollectionConfig } from 'payload'
import { adminOnly, staffOnly } from '@/backend/access/app-access'

export const Automations: CollectionConfig = {
  slug: 'automatizaciones',
  labels: { singular: 'Automatización', plural: 'Automatizaciones' },
  admin: { group: 'Operaciones', useAsTitle: 'name' },
  access: { create: adminOnly, read: staffOnly, update: adminOnly, delete: adminOnly },
  fields: [
    { name: 'name', label: 'Nombre', type: 'text', required: true },
    {
      name: 'kind',
      label: 'Proceso',
      type: 'select',
      required: true,
      options: ['detectar_horarios', 'renovar_qr', 'cerrar_sesiones', 'generar_alertas'],
    },
    { name: 'enabled', label: 'Activa', type: 'checkbox', defaultValue: true },
    {
      name: 'cron',
      label: 'Programación cron',
      type: 'text',
      required: true,
      defaultValue: '0 * * * * *',
    },
    { name: 'lastRunAt', label: 'Última ejecución', type: 'date' },
    { name: 'lastResult', label: 'Último resultado', type: 'json' },
  ],
}
