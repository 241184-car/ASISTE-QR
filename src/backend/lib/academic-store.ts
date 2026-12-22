import 'server-only'
import { FieldPath, type DocumentSnapshot } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { getAdminFirestore } from '@/backend/lib/firebase/admin'
import { logServerError } from '@/backend/lib/observability'
import { mapCourse, mapEnrollment } from '@/backend/modules/academic/services/mappers'
import type { Course, Enrollment } from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import { enrollmentDocId } from '@/shared/models/ids'

export type CourseWithLocation = {
  course: Course
  raw: Record<string, unknown>
}

export type EnrollmentRecord = {
  exists: boolean
  enrollment: Enrollment | null
}

type SqlCourseRow = {
  id: string
  code: string
  name: string
  period: string
  cycle: string
  section: string
  teacherUid: string
  enrollmentCode: string
  location: unknown
  status: string
  createdAt: Date
  updatedAt: Date
}

type SqlEnrollmentPeriodRow = {
  startedAt: Date
  endedAt: Date | null
}

type SqlEnrollmentRow = {
  id: string
  courseId: string
  studentId: string
  teacherUid: string
  status: string
  enrolledAt: Date
  createdAt: Date
  updatedAt: Date
  activePeriods: SqlEnrollmentPeriodRow[]
}

export type DirectoryPage<T> = {
  items: T[]
  nextCursor: string | null
}

export function fromSqlCourse(row: SqlCourseRow): Course | null {
  return mapCourse(row.id, {
    code: row.code,
    name: row.name,
    period: row.period,
    cycle: row.cycle,
    section: row.section,
    teacherUid: row.teacherUid,
    enrollmentCode: row.enrollmentCode,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

export function fromSqlEnrollment(row: SqlEnrollmentRow): Enrollment | null {
  return mapEnrollment(row.id, {
    courseId: row.courseId,
    studentId: row.studentId,
    teacherUid: row.teacherUid,
    status: row.status,
    enrolledAt: row.enrolledAt,
    activePeriods: row.activePeriods.map((period) => ({
      startedAt: period.startedAt,
      endedAt: period.endedAt,
    })),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  })
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size))
  }
  return groups
}

const enrollmentInclude = {
  activePeriods: { orderBy: { id: 'asc' as const } },
}

function sqlCourseEntry(row: SqlCourseRow): CourseWithLocation | null {
  const course = fromSqlCourse(row)
  if (!course) return null
  return { course, raw: { location: row.location ?? null } }
}

/**
 * Lee un curso priorizando PostgreSQL cuando el backend relacional está activo.
 * Devuelve también los campos crudos necesarios para la configuración de
 * ubicación QR. Si no lo encuentra o falla la base, cae a Firestore.
 */
export async function readCourseWithLocation(courseId: string): Promise<CourseWithLocation | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().course.findUnique({ where: { id: courseId } })
      if (row) {
        const entry = sqlCourseEntry(row)
        if (entry) return entry
      }
    } catch (error) {
      logServerError('academic-store:course', error, { courseId })
    }
  }

  try {
    const snapshot: DocumentSnapshot = await getAdminFirestore()
      .collection(COLLECTIONS.courses)
      .doc(courseId)
      .get()
    if (!snapshot.exists) return null
    const course = mapCourse(snapshot.id, snapshot.data())
    if (!course) return null
    return { course, raw: snapshot.data() ?? {} }
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:course-fallback', error, { courseId })
      return null
    }
    throw error
  }
}

export async function readCourse(courseId: string): Promise<Course | null> {
  const entry = await readCourseWithLocation(courseId)
  return entry?.course ?? null
}

export async function readCoursesWithLocation(
  courseIds: string[],
): Promise<Map<string, CourseWithLocation>> {
  const result = new Map<string, CourseWithLocation>()
  const unique = [...new Set(courseIds)]
  if (unique.length === 0) return result
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().course.findMany({ where: { id: { in: unique } } })
      for (const row of rows) {
        const entry = sqlCourseEntry(row)
        if (entry) result.set(entry.course.id, entry)
      }
      missing = unique.filter((id) => !result.has(id))
    } catch (error) {
      logServerError('academic-store:courses', error, { count: unique.length })
    }
  }

  if (missing.length === 0) return result
  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    let documents: DocumentSnapshot[]
    try {
      documents = await db.getAll(
        ...group.map((courseId) => db.collection(COLLECTIONS.courses).doc(courseId)),
      )
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('academic-store:courses-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
    for (const document of documents) {
      if (!document.exists) continue
      const course = mapCourse(document.id, document.data())
      if (course) result.set(document.id, { course, raw: document.data() ?? {} })
    }
  }
  return result
}

export async function readCoursesByIds(courseIds: string[]): Promise<Map<string, Course>> {
  const entries = await readCoursesWithLocation(courseIds)
  const result = new Map<string, Course>()
  for (const [id, entry] of entries) result.set(id, entry.course)
  return result
}

export async function readCoursesByTeacher(teacherUid: string, limit: number): Promise<Course[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().course.findMany({
        where: { teacherUid },
        orderBy: { code: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const course = fromSqlCourse(row)
        return course ? [course] : []
      })
    } catch (error) {
      logServerError('academic-store:courses-by-teacher', error, { teacherUid })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.courses)
      .where('teacherUid', '==', teacherUid)
      .orderBy('code')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const course = mapCourse(document.id, document.data())
      return course ? [course] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:courses-by-teacher-fallback', error, { teacherUid })
      return []
    }
    throw error
  }
}

export async function readAllCourses(limit: number): Promise<Course[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().course.findMany({
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const course = fromSqlCourse(row)
        return course ? [course] : []
      })
    } catch (error) {
      logServerError('academic-store:all-courses', error)
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.courses)
      .orderBy(FieldPath.documentId())
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const course = mapCourse(document.id, document.data())
      return course ? [course] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:all-courses-fallback', error)
      return []
    }
    throw error
  }
}

export async function findCoursesByEnrollmentCode(code: string, limit = 2): Promise<Course[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().course.findMany({
        where: { enrollmentCode: code },
        orderBy: { id: 'asc' },
        take: limit,
      })
      return rows.flatMap((row) => {
        const course = fromSqlCourse(row)
        return course ? [course] : []
      })
    } catch (error) {
      logServerError('academic-store:courses-by-code', error, { code })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.courses)
      .where('enrollmentCode', '==', code)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const course = mapCourse(document.id, document.data())
      return course ? [course] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:courses-by-code-fallback', error, { code })
      return []
    }
    throw error
  }
}

export async function readStudentEnrollments(
  studentId: string,
  limit: number,
): Promise<Enrollment[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().enrollment.findMany({
        where: { studentId },
        orderBy: { courseId: 'asc' },
        take: limit,
        include: enrollmentInclude,
      })
      return rows.flatMap((row) => {
        const enrollment = fromSqlEnrollment(row)
        return enrollment ? [enrollment] : []
      })
    } catch (error) {
      logServerError('academic-store:student-enrollments', error, { studentId })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.enrollments)
      .where('studentId', '==', studentId)
      .orderBy('courseId')
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const enrollment = mapEnrollment(document.id, document.data())
      return enrollment ? [enrollment] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:student-enrollments-fallback', error, { studentId })
      return []
    }
    throw error
  }
}

export async function readTeacherEnrollments(
  teacherUid: string,
  limit: number,
): Promise<Enrollment[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().enrollment.findMany({
        where: { teacherUid },
        orderBy: { id: 'asc' },
        take: limit,
        include: enrollmentInclude,
      })
      return rows.flatMap((row) => {
        const enrollment = fromSqlEnrollment(row)
        return enrollment ? [enrollment] : []
      })
    } catch (error) {
      logServerError('academic-store:teacher-enrollments', error, { teacherUid })
    }
  }

  try {
    const snapshot = await getAdminFirestore()
      .collection(COLLECTIONS.enrollments)
      .where('teacherUid', '==', teacherUid)
      .limit(limit)
      .get()
    return snapshot.docs.flatMap((document) => {
      const enrollment = mapEnrollment(document.id, document.data())
      return enrollment ? [enrollment] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:teacher-enrollments-fallback', error, { teacherUid })
      return []
    }
    throw error
  }
}

export async function readCourseEnrollments(
  courseId: string,
  limit?: number,
): Promise<Enrollment[]> {
  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().enrollment.findMany({
        where: { courseId },
        orderBy: { id: 'asc' },
        ...(limit !== undefined ? { take: limit } : {}),
        include: enrollmentInclude,
      })
      return rows.flatMap((row) => {
        const enrollment = fromSqlEnrollment(row)
        return enrollment ? [enrollment] : []
      })
    } catch (error) {
      logServerError('academic-store:course-enrollments', error, { courseId })
    }
  }

  try {
    const query = getAdminFirestore()
      .collection(COLLECTIONS.enrollments)
      .where('courseId', '==', courseId)
    const snapshot = await (limit !== undefined ? query.limit(limit) : query).get()
    return snapshot.docs.flatMap((document) => {
      const enrollment = mapEnrollment(document.id, document.data())
      return enrollment ? [enrollment] : []
    })
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:course-enrollments-fallback', error, { courseId })
      return []
    }
    throw error
  }
}

export async function readEnrollmentsByCourses(
  courseIds: string[],
  limit: number,
): Promise<Enrollment[]> {
  const unique = [...new Set(courseIds)]
  if (unique.length === 0 || limit <= 0) return []

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().enrollment.findMany({
        where: { courseId: { in: unique } },
        orderBy: { id: 'asc' },
        take: limit,
        include: enrollmentInclude,
      })
      return rows.flatMap((row) => {
        const enrollment = fromSqlEnrollment(row)
        return enrollment ? [enrollment] : []
      })
    } catch (error) {
      logServerError('academic-store:enrollments-by-courses', error, { count: unique.length })
    }
  }

  const db = getAdminFirestore()
  const result: Enrollment[] = []
  for (const group of chunk(unique, 30)) {
    const remaining = limit - result.length
    if (remaining <= 0) break
    try {
      const snapshot = await db
        .collection(COLLECTIONS.enrollments)
        .where('courseId', 'in', group)
        .limit(remaining)
        .get()
      for (const document of snapshot.docs) {
        const enrollment = mapEnrollment(document.id, document.data())
        if (enrollment) result.push(enrollment)
      }
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('academic-store:enrollments-by-courses-fallback', error, {
          count: group.length,
        })
        continue
      }
      throw error
    }
  }
  return result
}

export async function readEnrollmentRecord(
  courseId: string,
  studentId: string,
): Promise<EnrollmentRecord> {
  const id = enrollmentDocId(courseId, studentId)
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().enrollment.findUnique({
        where: { id },
        include: enrollmentInclude,
      })
      if (row) {
        return { exists: true, enrollment: fromSqlEnrollment(row) }
      }
    } catch (error) {
      logServerError('academic-store:enrollment', error, { courseId, studentId })
    }
  }

  try {
    const snapshot = await getAdminFirestore().collection(COLLECTIONS.enrollments).doc(id).get()
    if (!snapshot.exists) return { exists: false, enrollment: null }
    return { exists: true, enrollment: mapEnrollment(snapshot.id, snapshot.data()) }
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('academic-store:enrollment-fallback', error, { courseId, studentId })
      return { exists: false, enrollment: null }
    }
    throw error
  }
}

export async function listCoursesPage(
  cursor: string | undefined,
  limit: number,
): Promise<DirectoryPage<Course>> {
  const prisma = getPrisma()
  const rows = await prisma.course.findMany({
    where: cursor ? { id: { gt: cursor } } : undefined,
    orderBy: { id: 'asc' },
    take: limit + 1,
  })
  const page = rows.slice(0, limit)
  return {
    items: page.flatMap((row) => {
      const course = fromSqlCourse(row)
      return course ? [course] : []
    }),
    nextCursor: rows.length > limit ? page.at(-1)!.id : null,
  }
}

export async function listEnrollmentsPage(
  cursor: string | undefined,
  limit: number,
): Promise<DirectoryPage<Enrollment>> {
  const prisma = getPrisma()
  const rows = await prisma.enrollment.findMany({
    where: cursor ? { id: { gt: cursor } } : undefined,
    orderBy: { id: 'asc' },
    take: limit + 1,
    include: enrollmentInclude,
  })
  const page = rows.slice(0, limit)
  return {
    items: page.flatMap((row) => {
      const enrollment = fromSqlEnrollment(row)
      return enrollment ? [enrollment] : []
    }),
    nextCursor: rows.length > limit ? page.at(-1)!.id : null,
  }
}
