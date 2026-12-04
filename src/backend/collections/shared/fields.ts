import type { Field } from 'payload'

/** Shared lifecycle field for academic master data. */
export const activeStatus: Field = {
  name: 'status',
  label: 'Estado',
  type: 'select',
  required: true,
  defaultValue: 'activo',
  options: [
    { label: 'Activo', value: 'activo' },
    { label: 'Inactivo', value: 'inactivo' },
  ],
}
