import assert from 'node:assert/strict'
import test from 'node:test'
import {
  TEACHER_DEPARTMENTS,
  displayTeacherDepartment,
  resolveTeacherDepartment,
} from '../../src/shared/constants/departments.ts'
import { validateRegistration } from '../../src/shared/validation/registration.ts'

test('los departamentos docentes son una lista cerrada y normalizada en UTF-8', () => {
  assert.ok(TEACHER_DEPARTMENTS.includes('Ingeniería de Sistemas'))
  assert.equal(resolveTeacherDepartment('Ingeniería de Sistemas'), 'Ingeniería de Sistemas')
  assert.equal(resolveTeacherDepartment('  ingenieria de sistemas '), 'Ingeniería de Sistemas')
  assert.equal(resolveTeacherDepartment('Ingenier??a de Sistemas'), 'Ingeniería de Sistemas')
  assert.equal(
    resolveTeacherDepartment('INGENIERIA INFORMATICA'),
    'Ingeniería Informática y de Sistemas',
  )
  assert.equal(resolveTeacherDepartment('Departamento inexistente'), null)
  assert.equal(resolveTeacherDepartment(''), null)
  assert.equal(resolveTeacherDepartment(123), null)
})

test('el texto visible del departamento repara codificación dañada', () => {
  assert.equal(displayTeacherDepartment('Ingenier??a de Sistemas'), 'Ingeniería de Sistemas')
  assert.equal(displayTeacherDepartment('IngenierÃ­a Civil'), 'Ingeniería Civil')
  assert.equal(displayTeacherDepartment('DEPARTAMENTO LIBRE'), 'DEPARTAMENTO LIBRE')
})

test('el registro valida estudiante y docente sin permitir roles privilegiados', () => {
  const base = {
    fullName: 'Persona de Prueba',
    email: 'persona@unamba.edu.pe',
    code: '20260001',
    program: 'Ingeniería de Sistemas',
    department: '',
    password: 'ClaveSegura2026',
    confirmation: 'ClaveSegura2026',
  }
  assert.equal(validateRegistration({ ...base, role: 'estudiante' }), null)
  assert.equal(
    validateRegistration({
      ...base,
      role: 'docente',
      department: 'Ingeniería de Sistemas',
      program: '',
    }),
    null,
  )
  assert.equal(
    validateRegistration({
      ...base,
      role: 'docente',
      department: 'Ingenier??a de Sistemas',
      program: '',
    }),
    null,
  )
  assert.match(validateRegistration({ ...base, role: 'administrador' }) ?? '', /rol válido/i)
  assert.match(validateRegistration({ ...base, role: 'monitor' }) ?? '', /rol válido/i)
  assert.match(
    validateRegistration({
      ...base,
      role: 'docente',
      department: '',
      program: '',
    }) ?? '',
    /departamento académico válido/i,
  )
  assert.match(
    validateRegistration({
      ...base,
      role: 'docente',
      department: 'Departamento inventado',
      program: '',
    }) ?? '',
    /departamento académico válido/i,
  )
  assert.match(
    validateRegistration({
      ...base,
      role: 'estudiante',
      password: 'corta',
      confirmation: 'corta',
    }) ?? '',
    /contraseña/i,
  )
  assert.match(
    validateRegistration({
      ...base,
      role: 'estudiante',
      confirmation: 'OtraClave2026',
    }) ?? '',
    /no coinciden/i,
  )
})
