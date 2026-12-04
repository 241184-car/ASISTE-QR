'use server'

import config from '@payload-config'
import { getPayload } from 'payload'
import { appAuth } from '@/backend/auth/app-auth'
import { limaDateParts } from '@/shared/attendance/rules'

export type DemoSeedState = {
  ok: boolean
  message: string
  credentials?: { email: string; password: string; role: string }[]
}

const DEMO_PASSWORD = 'Demo2026!'
const DEMO_PERIOD = '2026-2'

const DEMO_ACCOUNTS = [
  {
    email: 'admin.demo@unamba.edu.pe',
    fullName: 'Administrador DEMO',
    role: 'administrador' as const,
  },
  {
    email: 'docente.demo@unamba.edu.pe',
    fullName: 'Docente DEMO',
    role: 'docente' as const,
  },
  {
    email: 'estudiante.demo@unamba.edu.pe',
    fullName: 'Estudiante DEMO',
    role: 'estudiante' as const,
  },
]

export async function seedDemoData(): Promise<DemoSeedState> {
  const user = await appAuth.currentUser()
  if (!user || user.role !== 'administrador') {
    return {
      ok: false,
      message: 'Solo un administrador de la aplicación puede cargar los datos DEMO.',
    }
  }

  try {
    const payload = await getPayload({ config })
    const created: string[] = []

    const ensureUser = async (account: (typeof DEMO_ACCOUNTS)[number]) => {
      const existing = await payload.find({
        collection: 'users',
        overrideAccess: true,
        depth: 0,
        limit: 1,
        where: { email: { equals: account.email } },
      })
      if (existing.docs[0]) {
        if (existing.docs[0].role !== account.role) {
          throw new Error(
            `La cuenta ${account.email} ya existe con el rol "${existing.docs[0].role}". ` +
              'Renómbrala o elimínala antes de cargar los datos DEMO.',
          )
        }
        return existing.docs[0]
      }

      const doc = await payload.create({
        collection: 'users',
        overrideAccess: true,
        data: {
          email: account.email,
          password: DEMO_PASSWORD,
          fullName: account.fullName,
          role: account.role,
          status: 'activo',
        },
      })
      created.push(`cuenta ${account.email}`)
      return doc
    }

    await ensureUser(DEMO_ACCOUNTS[0])
    const teacherUser = await ensureUser(DEMO_ACCOUNTS[1])
    const studentUser = await ensureUser(DEMO_ACCOUNTS[2])

    const existingTeacher = await payload.find({
      collection: 'docentes',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        or: [{ teacherCode: { equals: 'DEMO-DOC-001' } }, { user: { equals: teacherUser.id } }],
      },
    })
    if (!existingTeacher.docs[0]) {
      await payload.create({
        collection: 'docentes',
        overrideAccess: true,
        data: {
          user: teacherUser.id,
          teacherCode: 'DEMO-DOC-001',
          dni: '70000002',
          firstNames: 'Docente',
          lastNames: 'DEMO',
          specialty: 'Ingeniería de Software',
          phone: '900000002',
          status: 'activo',
        },
      })
      created.push('docente DEMO')
    }

    const existingStudent = await payload.find({
      collection: 'estudiantes',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        or: [{ studentCode: { equals: 'DEMO-2026-001' } }, { user: { equals: studentUser.id } }],
      },
    })
    if (!existingStudent.docs[0]) {
      await payload.create({
        collection: 'estudiantes',
        overrideAccess: true,
        data: {
          user: studentUser.id,
          studentCode: 'DEMO-2026-001',
          dni: '70000001',
          firstNames: 'Estudiante',
          lastNames: 'DEMO',
          phone: '900000001',
          school: 'Ingeniería Informática y de Sistemas',
          cycle: 8,
          status: 'activo',
        },
      })
      created.push('estudiante DEMO')
    }

    const existingCourse = await payload.find({
      collection: 'cursos',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { code: { equals: 'DEMO-101' } },
    })
    let course = existingCourse.docs[0]
    if (!course) {
      course = await payload.create({
        collection: 'cursos',
        overrideAccess: true,
        data: {
          code: 'DEMO-101',
          name: 'Proyecto de Software (DEMO)',
          description: 'Curso creado exclusivamente para la demostración de ASISTE QR.',
          teacher: teacherUser.id,
          academicPeriod: DEMO_PERIOD,
          cycle: 8,
          section: 'A',
          status: 'activo',
        },
      })
      created.push('curso DEMO-101')
    }

    const { dayName } = limaDateParts(new Date())
    // Schedules only support Monday–Saturday. On Sunday, create the demo
    // schedule for Monday so the record is valid without changing the schema.
    const scheduleDay = dayName === 'domingo' ? 'lunes' : dayName
    const existingSchedule = await payload.find({
      collection: 'horarios',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        and: [
          { course: { equals: course.id } },
          { day: { equals: scheduleDay } },
          { startTime: { equals: '08:00' } },
        ],
      },
    })
    if (!existingSchedule.docs[0]) {
      await payload.create({
        collection: 'horarios',
        overrideAccess: true,
        data: {
          course: course.id,
          teacher: teacherUser.id,
          day: scheduleDay,
          startTime: '08:00',
          endTime: '10:00',
          classroom: 'LAB-01',
          academicPeriod: DEMO_PERIOD,
          automatic: false,
        },
      })
      created.push('horario DEMO')
    }

    const existingEnrollment = await payload.find({
      collection: 'matriculas',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: {
        and: [
          { student: { equals: studentUser.id } },
          { course: { equals: course.id } },
          { period: { equals: DEMO_PERIOD } },
        ],
      },
    })
    if (!existingEnrollment.docs[0]) {
      await payload.create({
        collection: 'matriculas',
        overrideAccess: true,
        data: {
          key: `${studentUser.id}:${course.id}:${DEMO_PERIOD}`,
          student: studentUser.id,
          course: course.id,
          period: DEMO_PERIOD,
          enrolledAt: new Date().toISOString(),
          status: 'activo',
        },
      })
      created.push('matrícula DEMO')
    }

    const existingEvent = await payload.find({
      collection: 'eventos',
      overrideAccess: true,
      depth: 0,
      limit: 1,
      where: { name: { equals: 'Feria de Proyectos DEMO' } },
    })
    if (!existingEvent.docs[0]) {
      const startsAt = new Date()
      startsAt.setDate(startsAt.getDate() + 7)
      const endsAt = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000)
      await payload.create({
        collection: 'eventos',
        overrideAccess: true,
        data: {
          name: 'Feria de Proyectos DEMO',
          description: 'Evento de ejemplo para mostrar el módulo de eventos.',
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          venue: 'Patio central UNAMBA',
          capacity: 120,
          status: 'programado',
        },
      })
      created.push('evento DEMO')
    }

    await payload.create({
      collection: 'auditoria',
      overrideAccess: true,
      data: {
        actor: user.id,
        action: 'DATOS_DEMO_CARGADOS',
        resource: 'sistema',
        details: { created },
      },
    })

    return {
      ok: true,
      message: created.length
        ? `Datos DEMO listos. Se crearon: ${created.join(', ')}.`
        : 'Los datos DEMO ya existían. No se modificó ningún registro.',
      credentials: DEMO_ACCOUNTS.map((account) => ({
        email: account.email,
        password: DEMO_PASSWORD,
        role: account.role,
      })),
    }
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof Error
          ? `No se pudieron cargar los datos DEMO: ${error.message}`
          : 'No se pudieron cargar los datos DEMO.',
    }
  }
}
