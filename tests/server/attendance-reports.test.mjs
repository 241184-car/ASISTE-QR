import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { getAdminApp, getAdminFirestore } from '../../src/backend/lib/firebase/admin.ts'
import { HttpError } from '../../src/backend/lib/firebase/server-auth.ts'
import { correctAttendanceStatus } from '../../src/backend/modules/attendance/services/attendance-corrections.ts'
import { generateSessionAbsences } from '../../src/backend/modules/attendance/services/automatic-absences.ts'
import {
  createAttendancePdf,
  createAttendanceWorkbook,
} from '../../src/backend/modules/reports/services/attendance-exports.ts'
import {
  parseAttendanceReportFilters,
  readAttendanceReport,
} from '../../src/backend/modules/reports/services/attendance-reports.ts'
import {
  COLLECTIONS,
  ATTENDANCE_SETTINGS_DOC,
  SETTINGS_COLLECTION,
} from '../../src/shared/models/collections.ts'
import {
  attendanceAuditDocId,
  attendanceDocId,
  enrollmentDocId,
  sessionDocId,
} from '../../src/shared/models/ids.ts'

const projectId = process.env.GCLOUD_PROJECT || process.env.FIREBASE_PROJECT_ID
if (!process.env.FIRESTORE_EMULATOR_HOST || !projectId?.startsWith('demo-')) {
  throw new Error('Estas pruebas solo se ejecutan dentro del emulador con un proyecto demo-*.')
}

const suffix = Date.now().toString(36)
const ids = {
  teacher: `report-teacher-${suffix}`,
  otherTeacher: `report-other-${suffix}`,
  admin: `report-admin-${suffix}`,
  course: `report-course-${suffix}`,
  session: '',
  present: `report-present-${suffix}`,
  late: `report-late-${suffix}`,
  justified: `report-justified-${suffix}`,
  absent: `report-absent-${suffix}`,
  future: `report-future-${suffix}`,
}
const db = getAdminFirestore()
const stamp = new Date()
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(stamp)
const date = new Date(`${today}T12:00:00Z`)
date.setUTCDate(date.getUTCDate() - 1)
const classDate = date.toISOString().slice(0, 10)
const tomorrow = new Date(`${today}T12:00:00Z`)
tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
const start = new Date(`${classDate}T09:00:00-05:00`)
const close = new Date(`${classDate}T10:00:00-05:00`)
const scheduleId = `report-schedule-${suffix}`
ids.session = sessionDocId(scheduleId, classDate)

function actor(role, uid) {
  return { uid, role, email: `${uid}@asiste.test`, emailVerified: true, token: {} }
}

const teacher = actor('docente', ids.teacher)
const otherTeacher = actor('docente', ids.otherTeacher)
const admin = actor('administrador', ids.admin)

function courseData(teacherUid) {
  return {
    code: `AS-${suffix}`,
    name: 'Curso para reportes',
    period: '2026-2',
    cycle: 'IX',
    section: 'A',
    teacherUid,
    status: 'activo',
    createdAt: stamp,
    updatedAt: stamp,
  }
}

function profileData(uid, code, name) {
  return {
    uid,
    code,
    fullName: name,
    email: `${uid}@asiste.test`,
    program: 'Ingeniería',
    department: 'Académico',
    status: 'activo',
    legacyId: null,
    createdAt: stamp,
    updatedAt: stamp,
  }
}

async function seedEnrollment(studentId, startedAt) {
  await db
    .collection(COLLECTIONS.enrollments)
    .doc(enrollmentDocId(ids.course, studentId))
    .set({
      courseId: ids.course,
      studentId,
      teacherUid: ids.teacher,
      status: 'activo',
      enrolledAt: startedAt,
      activePeriods: [{ startedAt, endedAt: null }],
      createdAt: stamp,
      updatedAt: stamp,
    })
}

await db.collection(COLLECTIONS.courses).doc(ids.course).set(courseData(ids.teacher))
await db
  .collection(COLLECTIONS.teachers)
  .doc(ids.teacher)
  .set(profileData(ids.teacher, `D-${suffix}`, 'Docente de prueba'))
for (const [studentId, name] of [
  [ids.present, 'Estudiante Presente'],
  [ids.late, 'Estudiante Tardanza'],
  [ids.justified, 'Estudiante Justificado'],
  [ids.absent, 'Estudiante Ausente'],
  [ids.future, 'Estudiante Futuro'],
]) {
  await db
    .collection(COLLECTIONS.students)
    .doc(studentId)
    .set(profileData(studentId, `E-${studentId.slice(-6)}`, name))
}
for (const studentId of [ids.present, ids.late, ids.justified, ids.absent]) {
  await seedEnrollment(studentId, new Date(`${classDate}T00:00:00Z`))
}
await seedEnrollment(ids.future, tomorrow)
await db.collection(COLLECTIONS.sessions).doc(ids.session).set({
  courseId: ids.course,
  scheduleId,
  teacherUid: ids.teacher,
  dateKey: classDate,
  startsAt: start,
  closesAt: close,
  status: 'cerrada',
  openedBy: ids.teacher,
  closedAt: close,
  createdAt: stamp,
  updatedAt: stamp,
})
for (const [studentId, status] of [
  [ids.present, 'presente'],
  [ids.late, 'tardanza'],
  [ids.justified, 'justificado'],
]) {
  await db
    .collection(COLLECTIONS.attendance)
    .doc(attendanceDocId(ids.session, studentId))
    .set({
      sessionId: ids.session,
      courseId: ids.course,
      studentId,
      teacherUid: ids.teacher,
      status,
      origin: 'qr',
      markedAt: new Date(`${classDate}T09:10:00-05:00`),
      validatedBy: null,
      createdAt: stamp,
    })
}
await db.collection(SETTINGS_COLLECTION).doc(ATTENDANCE_SETTINGS_DOC).set({
  presentMinutes: 10,
  lateMinutes: 10,
  qrWindowSeconds: 30,
  timezone: 'America/Lima',
  updatedAt: stamp,
})

test('genera ausencias idempotentemente, conserva matrículas y expone reportes y exportaciones', async () => {
  await assert.rejects(
    () => generateSessionAbsences(otherTeacher, ids.session),
    (error) => error instanceof HttpError && error.status === 403,
  )

  const generated = await Promise.all(
    Array.from({ length: 4 }, () => generateSessionAbsences(teacher, ids.session)),
  )
  assert.equal(
    generated.reduce((total, result) => total + result.created, 0),
    1,
  )
  assert.ok(generated.every((result) => result.eligible === 4))

  const autoRef = db
    .collection(COLLECTIONS.attendance)
    .doc(attendanceDocId(ids.session, ids.absent))
  const automatic = await autoRef.get()
  assert.equal(automatic.get('status'), 'ausente')
  assert.equal(automatic.get('origin'), 'automatico')
  assert.equal(automatic.get('markedAt').toDate().toISOString(), close.toISOString())

  for (const [studentId, status] of [
    [ids.present, 'presente'],
    [ids.late, 'tardanza'],
    [ids.justified, 'justificado'],
  ]) {
    const record = await db
      .collection(COLLECTIONS.attendance)
      .doc(attendanceDocId(ids.session, studentId))
      .get()
    assert.equal(record.get('status'), status)
    assert.equal(record.get('origin'), 'qr')
  }
  assert.equal(
    (
      await db
        .collection(COLLECTIONS.attendance)
        .doc(attendanceDocId(ids.session, ids.future))
        .get()
    ).exists,
    false,
  )

  const correctionInput = {
    sessionId: ids.session,
    studentId: ids.absent,
    status: 'tardanza',
    reason: 'Se verificó el registro de clase',
    requestId: `retry-${suffix}`,
  }
  await assert.rejects(
    () => correctAttendanceStatus(otherTeacher, correctionInput),
    (error) => error instanceof HttpError && error.status === 403,
  )
  const corrected = await correctAttendanceStatus(teacher, correctionInput)
  assert.equal(corrected.changed, true)
  assert.equal((await correctAttendanceStatus(teacher, correctionInput)).changed, false)
  await assert.rejects(
    () =>
      correctAttendanceStatus(teacher, {
        ...correctionInput,
        status: 'presente',
      }),
    (error) => error instanceof HttpError && error.status === 409,
  )

  const audit = await db
    .collection(COLLECTIONS.attendanceAudit)
    .doc(attendanceAuditDocId(corrected.attendanceId, correctionInput.requestId))
    .get()
  assert.equal(audit.get('previousStatus'), 'ausente')
  assert.equal(audit.get('newStatus'), 'tardanza')
  assert.equal(audit.get('reason'), correctionInput.reason)
  assert.equal(audit.get('actorUid'), ids.teacher)

  const filters = parseAttendanceReportFilters({
    fromDate: classDate,
    toDate: classDate,
    courseId: ids.course,
    academicPeriod: '2026-2',
  })
  const report = await readAttendanceReport(teacher, filters)
  assert.equal(report.summary.sessions, 1)
  assert.equal(report.summary.eligibleOccurrences, 4)
  assert.equal(report.sessions[0].roster.length, 4)
  assert.equal(report.sessions[0].counts.presente, 1)
  assert.equal(report.sessions[0].counts.tardanza, 2)
  assert.equal(report.sessions[0].counts.justificado, 1)
  assert.equal(
    report.sessions[0].roster.find((row) => row.studentId === ids.absent).origin,
    'automatico',
  )
  assert.equal(report.students.length, 4)
  assert.equal(report.courses.length, 1)
  assert.equal(report.summary.attendanceRate, 100)

  const adminReport = await readAttendanceReport(admin, filters)
  assert.equal(adminReport.teachers[0].teacherUid, ids.teacher)
  assert.equal(adminReport.periods[0].academicPeriod, '2026-2')
  await assert.rejects(
    () =>
      readAttendanceReport(otherTeacher, {
        ...filters,
        courseId: ids.course,
      }),
    (error) => error instanceof HttpError && error.status === 403,
  )

  const workbookBytes = await createAttendanceWorkbook(report)
  assert.equal(workbookBytes.subarray(0, 2).toString(), 'PK')
  const ExcelJS = (await import('exceljs')).default
  const parsedWorkbook = new ExcelJS.Workbook()
  await parsedWorkbook.xlsx.load(workbookBytes)
  assert.deepEqual(
    parsedWorkbook.worksheets.map((sheet) => sheet.name),
    ['Resumen', 'Asistencia', 'Cursos', 'Docentes', 'Estudiantes', 'Periodos'],
  )
  assert.equal(parsedWorkbook.getWorksheet('Asistencia').rowCount, 5)

  const pdfBytes = await createAttendancePdf(report)
  assert.equal(Buffer.from(pdfBytes).subarray(0, 4).toString(), '%PDF')
})

after(async () => {
  const attendance = db.collection(COLLECTIONS.attendance)
  const records = await attendance.where('sessionId', '==', ids.session).get()
  const audits = await db
    .collection(COLLECTIONS.attendanceAudit)
    .where('sessionId', '==', ids.session)
    .get()
  const enrollmentIds = [ids.present, ids.late, ids.justified, ids.absent, ids.future].map(
    (studentId) => enrollmentDocId(ids.course, studentId),
  )
  const refs = [
    ...records.docs.map((document) => document.ref),
    ...audits.docs.map((document) => document.ref),
    ...enrollmentIds.map((id) => db.collection(COLLECTIONS.enrollments).doc(id)),
    db.collection(COLLECTIONS.sessions).doc(ids.session),
    db.collection(COLLECTIONS.courses).doc(ids.course),
    db.collection(COLLECTIONS.teachers).doc(ids.teacher),
    ...[ids.present, ids.late, ids.justified, ids.absent, ids.future].map((id) =>
      db.collection(COLLECTIONS.students).doc(id),
    ),
  ]
  for (let index = 0; index < refs.length; index += 400) {
    const batch = db.batch()
    for (const ref of refs.slice(index, index + 400)) batch.delete(ref)
    await batch.commit()
  }
  await (await import('firebase-admin/app')).deleteApp(getAdminApp())
})
