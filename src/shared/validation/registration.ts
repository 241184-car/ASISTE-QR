import { resolveTeacherDepartment } from '@/shared/constants/departments'
import { normalizeText } from '@/shared/text/utf8'

export const REGISTRATION_ROLES = ['estudiante', 'docente'] as const
export type RegistrationRole = (typeof REGISTRATION_ROLES)[number]

export type RegistrationInput = {
  fullName: string
  email: string
  role: string
  code: string
  program?: string
  department?: string
  password: string
  confirmation: string
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export function isRegistrationRole(value: unknown): value is RegistrationRole {
  return value === 'estudiante' || value === 'docente'
}

export function validateRegistration(input: RegistrationInput): string | null {
  const fullName = normalizeText(input.fullName)
  if (fullName.length < 2 || fullName.length > 120) {
    return 'Escribe tu nombre completo (entre 2 y 120 caracteres).'
  }
  if (!EMAIL_PATTERN.test(input.email.trim())) {
    return 'El correo no tiene un formato válido.'
  }
  if (!isRegistrationRole(input.role)) {
    return 'Selecciona un rol válido (estudiante o docente).'
  }
  const code = input.code.trim()
  if (code.length === 0 || code.length > 40) {
    return 'Ingresa tu código institucional (entre 1 y 40 caracteres).'
  }
  if (input.role === 'docente') {
    if (!resolveTeacherDepartment(input.department)) {
      return 'Selecciona un departamento académico válido.'
    }
  } else {
    const program = normalizeText(input.program ?? '')
    if (program.length < 2 || program.length > 120) {
      return 'Escribe tu programa o carrera (entre 2 y 120 caracteres).'
    }
  }
  if (input.password.length < 8 || input.password.length > 128) {
    return 'La contraseña debe tener entre 8 y 128 caracteres.'
  }
  if (input.password !== input.confirmation) {
    return 'Las contraseñas no coinciden.'
  }
  return null
}
