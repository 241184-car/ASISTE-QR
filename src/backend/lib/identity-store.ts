import 'server-only'
import type { DocumentSnapshot } from 'firebase-admin/firestore'
import { getPrisma } from '@/backend/lib/db'
import { isPostgresBackendEnabled } from '@/backend/lib/data-backend'
import { getAdminFirestore, isFirebaseAdminConfigured } from '@/backend/lib/firebase/admin'
import { HttpError } from '@/backend/lib/firebase/server-auth'
import { logServerError } from '@/backend/lib/observability'
import { mapAppUser, mapStudent, mapTeacher } from '@/backend/modules/academic/services/mappers'
import {
  isAccountStatus,
  type AccountStatus,
  type AppUser,
  type StudentProfile,
  type TeacherProfile,
} from '@/shared/models/academic'
import { COLLECTIONS } from '@/shared/models/collections'
import { isAppRole, type AppRole } from '@/shared/types/roles'

export type AccountRecord = {
  uid: string
  fullName: string
  email: string
  role: AppRole | null
  status: string | null
  emailVerified: boolean
  source: 'postgres' | 'firestore'
}

function firestoreAccount(uid: string, data: Record<string, unknown> | undefined): AccountRecord {
  const role = data?.role
  return {
    uid,
    fullName: typeof data?.fullName === 'string' ? data.fullName : '',
    email: typeof data?.email === 'string' ? data.email : '',
    role: isAppRole(role) ? role : null,
    status: typeof data?.status === 'string' ? data.status : null,
    emailVerified: data?.emailVerified === true,
    source: 'firestore',
  }
}

type SqlProfileRow = {
  uid: string
  fullName: string
  email: string
  status: string
  legacyId: string | null
  createdAt: Date
  updatedAt: Date
}

type SqlUserRow = Omit<SqlProfileRow, 'status'> & {
  role: string
  status: string
  emailVerified: boolean
}
type SqlStudentRow = SqlProfileRow & { code: string; program: string }
type SqlTeacherRow = SqlProfileRow & { code: string; department: string }

function toAccountStatus(value: string): AccountStatus | null {
  return isAccountStatus(value) ? value : null
}

function fromSqlUser(row: SqlUserRow): AppUser | null {
  const role = isAppRole(row.role) ? row.role : null
  const status = toAccountStatus(row.status)
  if (!role || !status) return null
  return {
    uid: row.uid,
    fullName: row.fullName,
    email: row.email,
    role,
    status,
    emailVerified: row.emailVerified,
    legacyId: row.legacyId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function fromSqlStudent(row: SqlStudentRow): StudentProfile | null {
  const status = toAccountStatus(row.status)
  if (!status) return null
  return {
    uid: row.uid,
    code: row.code,
    fullName: row.fullName,
    email: row.email,
    program: row.program,
    status,
    legacyId: row.legacyId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

function fromSqlTeacher(row: SqlTeacherRow): TeacherProfile | null {
  const status = toAccountStatus(row.status)
  if (!status) return null
  return {
    uid: row.uid,
    code: row.code,
    fullName: row.fullName,
    email: row.email,
    department: row.department,
    status,
    legacyId: row.legacyId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  }
}

/**
 * Lee la cuenta de aplicación (`users/{uid}`) priorizando PostgreSQL cuando
 * el backend relacional está activo. Si el documento aún no se migró, cae a
 * Firestore para mantener operativa la convivencia durante la transición.
 */
export async function readAccountRecord(uid: string): Promise<AccountRecord | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const account = await getPrisma().user.findUnique({ where: { uid } })
      if (account) {
        return {
          uid: account.uid,
          fullName: account.fullName,
          email: account.email,
          role: isAppRole(account.role) ? account.role : null,
          status: isAccountStatus(account.status) ? account.status : null,
          emailVerified: account.emailVerified,
          source: 'postgres',
        }
      }
    } catch (error) {
      logServerError('identity-store:account', error, { uid })
    }
  }

  const snapshot = await getAdminFirestore().collection(COLLECTIONS.users).doc(uid).get()
  if (!snapshot.exists) return null
  return firestoreAccount(snapshot.id, snapshot.data())
}

/**
 * Exige que la cuenta exista, esté activa y conserve el rol esperado. Es el
 * reemplazo directo de las lecturas de `users/{uid}.status` que hacían los
 * paneles y rutas privilegiadas antes de la migración.
 */
export async function requireActiveAccount(
  uid: string,
  options: { role?: AppRole | null; message: string },
): Promise<AccountRecord> {
  const account = await readAccountRecord(uid)
  if (
    !account ||
    account.status !== 'activo' ||
    (options.role !== undefined && account.role !== options.role)
  ) {
    throw new HttpError(403, 'inactive-account', options.message)
  }
  return account
}

export async function readAppUser(uid: string): Promise<AppUser | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().user.findUnique({ where: { uid } })
      const user = row ? fromSqlUser(row) : null
      if (user) return user
    } catch (error) {
      logServerError('identity-store:user', error, { uid })
    }
  }
  let snapshot: DocumentSnapshot
  try {
    snapshot = await getAdminFirestore().collection(COLLECTIONS.users).doc(uid).get()
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('identity-store:user-fallback', error, { uid })
      return null
    }
    throw error
  }
  return snapshot.exists ? mapAppUser(snapshot.id, snapshot.data()) : null
}

export async function readStudentProfile(uid: string): Promise<StudentProfile | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().student.findUnique({ where: { uid } })
      const student = row ? fromSqlStudent(row) : null
      if (student) return student
    } catch (error) {
      logServerError('identity-store:student', error, { uid })
    }
  }
  try {
    const snapshot = await getAdminFirestore().collection(COLLECTIONS.students).doc(uid).get()
    return snapshot.exists ? mapStudent(snapshot.id, snapshot.data()) : null
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('identity-store:student-fallback', error, { uid })
      return null
    }
    throw error
  }
}

export async function readTeacherProfile(uid: string): Promise<TeacherProfile | null> {
  if (isPostgresBackendEnabled()) {
    try {
      const row = await getPrisma().teacher.findUnique({ where: { uid } })
      const teacher = row ? fromSqlTeacher(row) : null
      if (teacher) return teacher
    } catch (error) {
      logServerError('identity-store:teacher', error, { uid })
    }
  }
  try {
    const snapshot = await getAdminFirestore().collection(COLLECTIONS.teachers).doc(uid).get()
    return snapshot.exists ? mapTeacher(snapshot.id, snapshot.data()) : null
  } catch (error) {
    if (isPostgresBackendEnabled()) {
      logServerError('identity-store:teacher-fallback', error, { uid })
      return null
    }
    throw error
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const groups: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size))
  }
  return groups
}

export async function readStudentProfiles(uids: string[]): Promise<Map<string, StudentProfile>> {
  const result = new Map<string, StudentProfile>()
  const unique = [...new Set(uids)]
  if (unique.length === 0) return result
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().student.findMany({ where: { uid: { in: unique } } })
      for (const row of rows) {
        const student = fromSqlStudent(row)
        if (student) result.set(student.uid, student)
      }
      missing = unique.filter((uid) => !result.has(uid))
    } catch (error) {
      logServerError('identity-store:students', error, { count: unique.length })
    }
  }

  if (missing.length === 0) return result
  if (isPostgresBackendEnabled() && !isFirebaseAdminConfigured()) return result

  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    let documents: DocumentSnapshot[]
    try {
      documents = await db.getAll(
        ...group.map((uid) => db.collection(COLLECTIONS.students).doc(uid)),
      )
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('identity-store:students-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
    for (const document of documents) {
      if (!document.exists) continue
      const student = mapStudent(document.id, document.data())
      if (student) result.set(document.id, student)
    }
  }
  return result
}

export async function readAppUsers(uids: string[]): Promise<Map<string, AppUser>> {
  const result = new Map<string, AppUser>()
  const unique = [...new Set(uids)]
  if (unique.length === 0) return result
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().user.findMany({ where: { uid: { in: unique } } })
      for (const row of rows) {
        const user = fromSqlUser(row)
        if (user) result.set(user.uid, user)
      }
      missing = unique.filter((uid) => !result.has(uid))
    } catch (error) {
      logServerError('identity-store:users', error, { count: unique.length })
    }
  }

  if (missing.length === 0) return result
  if (isPostgresBackendEnabled() && !isFirebaseAdminConfigured()) return result

  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    let documents: DocumentSnapshot[]
    try {
      documents = await db.getAll(...group.map((uid) => db.collection(COLLECTIONS.users).doc(uid)))
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('identity-store:users-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
    for (const document of documents) {
      if (!document.exists) continue
      const user = mapAppUser(document.id, document.data())
      if (user) result.set(document.id, user)
    }
  }
  return result
}

export async function readTeacherProfiles(uids: string[]): Promise<Map<string, TeacherProfile>> {
  const result = new Map<string, TeacherProfile>()
  const unique = [...new Set(uids)]
  if (unique.length === 0) return result
  let missing = unique

  if (isPostgresBackendEnabled()) {
    try {
      const rows = await getPrisma().teacher.findMany({ where: { uid: { in: unique } } })
      for (const row of rows) {
        const teacher = fromSqlTeacher(row)
        if (teacher) result.set(teacher.uid, teacher)
      }
      missing = unique.filter((uid) => !result.has(uid))
    } catch (error) {
      logServerError('identity-store:teachers', error, { count: unique.length })
    }
  }

  if (missing.length === 0) return result
  if (isPostgresBackendEnabled() && !isFirebaseAdminConfigured()) return result

  const db = getAdminFirestore()
  for (const group of chunk(missing, 100)) {
    let documents: DocumentSnapshot[]
    try {
      documents = await db.getAll(
        ...group.map((uid) => db.collection(COLLECTIONS.teachers).doc(uid)),
      )
    } catch (error) {
      if (isPostgresBackendEnabled()) {
        logServerError('identity-store:teachers-fallback', error, { count: group.length })
        continue
      }
      throw error
    }
    for (const document of documents) {
      if (!document.exists) continue
      const teacher = mapTeacher(document.id, document.data())
      if (teacher) result.set(document.id, teacher)
    }
  }
  return result
}

export type DirectoryPage<T> = {
  items: T[]
  nextCursor: string | null
}

/**
 * Listados paginados del panel administrador desde PostgreSQL, en el mismo
 * orden por ID que Firestore. Solo se invocan con el backend relacional activo.
 */
export async function listUsersPage(
  cursor: string | undefined,
  limit: number,
): Promise<DirectoryPage<AppUser>> {
  const prisma = getPrisma()
  const rows = await prisma.user.findMany({
    where: cursor ? { uid: { gt: cursor } } : undefined,
    orderBy: { uid: 'asc' },
    take: limit + 1,
  })
  const page = rows.slice(0, limit)
  return {
    items: page.flatMap((row) => {
      const user = fromSqlUser(row)
      return user ? [user] : []
    }),
    nextCursor: rows.length > limit ? page.at(-1)!.uid : null,
  }
}

export async function listStudentsPage(
  cursor: string | undefined,
  limit: number,
): Promise<DirectoryPage<StudentProfile>> {
  const prisma = getPrisma()
  const rows = await prisma.student.findMany({
    where: cursor ? { uid: { gt: cursor } } : undefined,
    orderBy: { uid: 'asc' },
    take: limit + 1,
  })
  const page = rows.slice(0, limit)
  return {
    items: page.flatMap((row) => {
      const student = fromSqlStudent(row)
      return student ? [student] : []
    }),
    nextCursor: rows.length > limit ? page.at(-1)!.uid : null,
  }
}

export async function listTeachersPage(
  cursor: string | undefined,
  limit: number,
): Promise<DirectoryPage<TeacherProfile>> {
  const prisma = getPrisma()
  const rows = await prisma.teacher.findMany({
    where: cursor ? { uid: { gt: cursor } } : undefined,
    orderBy: { uid: 'asc' },
    take: limit + 1,
  })
  const page = rows.slice(0, limit)
  return {
    items: page.flatMap((row) => {
      const teacher = fromSqlTeacher(row)
      return teacher ? [teacher] : []
    }),
    nextCursor: rows.length > limit ? page.at(-1)!.uid : null,
  }
}
