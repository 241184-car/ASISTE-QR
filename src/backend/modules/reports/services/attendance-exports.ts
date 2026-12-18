import 'server-only'
import ExcelJS from 'exceljs'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { AttendanceReportData } from '@/shared/contracts/reports'

function addTable(
  workbook: ExcelJS.Workbook,
  name: string,
  columns: { header: string; key: string; width: number }[],
  rows: Record<string, string | number>[],
): void {
  const sheet = workbook.addWorksheet(name)
  sheet.columns = columns
  sheet.addRows(rows)
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF102A43' } }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  sheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + columns.length)}1` }
}

function countsAsRow(counts: AttendanceReportData['summary']['counts']) {
  return {
    Presente: counts.presente,
    Tardanza: counts.tardanza,
    Ausente: counts.ausente,
    Justificado: counts.justificado,
    Pendiente: counts.pendiente,
  }
}

export async function createAttendanceWorkbook(report: AttendanceReportData): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'ASISTE QR'
  workbook.created = new Date(report.generatedAt)
  workbook.subject = 'Reporte académico de asistencia'

  addTable(
    workbook,
    'Resumen',
    [
      { header: 'Indicador', key: 'indicator', width: 32 },
      { header: 'Valor', key: 'value', width: 24 },
    ],
    [
      { indicator: 'Desde', value: report.filters.fromDate },
      { indicator: 'Hasta', value: report.filters.toDate },
      { indicator: 'Curso', value: report.filters.courseId ?? 'Todos' },
      { indicator: 'Periodo académico', value: report.filters.academicPeriod ?? 'Todos' },
      { indicator: 'Sesiones', value: report.summary.sessions },
      { indicator: 'Estudiantes únicos', value: report.summary.students },
      { indicator: 'Ocurrencias matriculadas', value: report.summary.eligibleOccurrences },
      { indicator: 'Porcentaje de asistencia', value: `${report.summary.attendanceRate}%` },
      ...Object.entries(countsAsRow(report.summary.counts)).map(([indicator, value]) => ({
        indicator,
        value,
      })),
    ],
  )

  addTable(
    workbook,
    'Asistencia',
    [
      { header: 'Fecha Lima', key: 'date', width: 14 },
      { header: 'Periodo', key: 'period', width: 18 },
      { header: 'Curso', key: 'course', width: 34 },
      { header: 'Docente', key: 'teacher', width: 28 },
      { header: 'Horario', key: 'time', width: 14 },
      { header: 'Código estudiante', key: 'studentCode', width: 20 },
      { header: 'Estudiante', key: 'student', width: 36 },
      { header: 'Estado', key: 'status', width: 16 },
      { header: 'Hora de registro', key: 'markedAt', width: 23 },
      { header: 'Origen', key: 'origin', width: 16 },
    ],
    report.sessions.flatMap((session) =>
      session.roster.map((row) => ({
        date: session.dateKey,
        period: session.academicPeriod,
        course: `${session.courseCode} · ${session.courseName}`,
        teacher: session.teacherName,
        time: `${session.startsAt} – ${session.closesAt}`,
        studentCode: row.studentCode,
        student: row.studentName,
        status: row.status,
        markedAt: row.markedAt ?? '',
        origin: row.origin ?? '',
      })),
    ),
  )

  addTable(
    workbook,
    'Cursos',
    [
      { header: 'Código', key: 'code', width: 18 },
      { header: 'Curso', key: 'name', width: 34 },
      { header: 'Periodo', key: 'period', width: 18 },
      { header: 'Docente', key: 'teacher', width: 28 },
      { header: 'Sesiones', key: 'sessions', width: 12 },
      { header: 'Presentes', key: 'present', width: 12 },
      { header: 'Tardanzas', key: 'late', width: 12 },
      { header: 'Ausentes', key: 'absent', width: 12 },
      { header: 'Justificados', key: 'justified', width: 14 },
      { header: 'Pendientes', key: 'pending', width: 12 },
      { header: '% asistencia', key: 'rate', width: 14 },
    ],
    report.courses.map((course) => ({
      code: course.courseCode,
      name: course.courseName,
      period: course.academicPeriod,
      teacher: course.teacherName,
      sessions: course.sessions,
      present: course.counts.presente,
      late: course.counts.tardanza,
      absent: course.counts.ausente,
      justified: course.counts.justificado,
      pending: course.counts.pendiente,
      rate: `${course.attendanceRate}%`,
    })),
  )

  addTable(
    workbook,
    'Docentes',
    [
      { header: 'Docente', key: 'teacher', width: 32 },
      { header: 'ID docente', key: 'uid', width: 26 },
      { header: 'Cursos', key: 'courses', width: 12 },
      { header: 'Sesiones', key: 'sessions', width: 12 },
      { header: 'Presentes', key: 'present', width: 12 },
      { header: 'Tardanzas', key: 'late', width: 12 },
      { header: 'Ausentes', key: 'absent', width: 12 },
      { header: 'Justificados', key: 'justified', width: 14 },
      { header: 'Pendientes', key: 'pending', width: 12 },
      { header: '% asistencia', key: 'rate', width: 14 },
    ],
    report.teachers.map((teacher) => ({
      teacher: teacher.teacherName,
      uid: teacher.teacherUid,
      courses: teacher.courses,
      sessions: teacher.sessions,
      present: teacher.counts.presente,
      late: teacher.counts.tardanza,
      absent: teacher.counts.ausente,
      justified: teacher.counts.justificado,
      pending: teacher.counts.pendiente,
      rate: `${teacher.attendanceRate}%`,
    })),
  )

  addTable(
    workbook,
    'Estudiantes',
    [
      { header: 'Código', key: 'code', width: 20 },
      { header: 'Estudiante', key: 'name', width: 34 },
      { header: 'Programa', key: 'program', width: 26 },
      { header: 'Cursos', key: 'courses', width: 12 },
      { header: 'Presentes', key: 'present', width: 12 },
      { header: 'Tardanzas', key: 'late', width: 12 },
      { header: 'Ausentes', key: 'absent', width: 12 },
      { header: 'Justificados', key: 'justified', width: 14 },
      { header: 'Pendientes', key: 'pending', width: 12 },
      { header: '% asistencia', key: 'rate', width: 14 },
    ],
    report.students.map((student) => ({
      code: student.studentCode,
      name: student.studentName,
      program: student.program,
      courses: student.courses,
      present: student.counts.presente,
      late: student.counts.tardanza,
      absent: student.counts.ausente,
      justified: student.counts.justificado,
      pending: student.counts.pendiente,
      rate: `${student.attendanceRate}%`,
    })),
  )

  addTable(
    workbook,
    'Periodos',
    [
      { header: 'Periodo académico', key: 'period', width: 24 },
      { header: 'Cursos', key: 'courses', width: 12 },
      { header: 'Sesiones', key: 'sessions', width: 12 },
      { header: 'Presentes', key: 'present', width: 12 },
      { header: 'Tardanzas', key: 'late', width: 12 },
      { header: 'Ausentes', key: 'absent', width: 12 },
      { header: 'Justificados', key: 'justified', width: 14 },
      { header: 'Pendientes', key: 'pending', width: 12 },
      { header: '% asistencia', key: 'rate', width: 14 },
    ],
    report.periods.map((period) => ({
      period: period.academicPeriod,
      courses: period.courses,
      sessions: period.sessions,
      present: period.counts.presente,
      late: period.counts.tardanza,
      absent: period.counts.ausente,
      justified: period.counts.justificado,
      pending: period.counts.pendiente,
      rate: `${period.attendanceRate}%`,
    })),
  )

  return Buffer.from(await workbook.xlsx.writeBuffer())
}

function safePdfText(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\u0020-\u00ff]/g, '?')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function createAttendancePdf(report: AttendanceReportData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const pageSize: [number, number] = [842, 595]
  let page = pdf.addPage(pageSize)
  let y = pageSize[1] - 42

  const addHeader = () => {
    page.drawText('ASISTE QR · Reporte académico de asistencia', {
      x: 32,
      y,
      size: 15,
      font: bold,
      color: rgb(0.06, 0.16, 0.26),
    })
    y -= 22
    page.drawText(
      safePdfText(
        `Periodo: ${report.filters.academicPeriod ?? 'Todos'} · Curso: ${report.filters.courseId ?? 'Todos'} · ${report.filters.fromDate} a ${report.filters.toDate}`,
      ),
      { x: 32, y, size: 8, font: regular, color: rgb(0.25, 0.32, 0.4) },
    )
    y -= 16
    page.drawText(
      safePdfText(
        `Sesiones: ${report.summary.sessions} · Estudiantes: ${report.summary.students} · Asistencia: ${report.summary.attendanceRate}% · Presente: ${report.summary.counts.presente} · Tarde: ${report.summary.counts.tardanza} · Ausente: ${report.summary.counts.ausente} · Justificado: ${report.summary.counts.justificado} · Pendiente: ${report.summary.counts.pendiente}`,
      ),
      { x: 32, y, size: 8, font: regular, color: rgb(0.25, 0.32, 0.4) },
    )
    y -= 18
    page.drawText('Fecha', { x: 32, y, size: 8, font: bold })
    page.drawText('Curso', { x: 95, y, size: 8, font: bold })
    page.drawText('Estudiante', { x: 270, y, size: 8, font: bold })
    page.drawText('Estado', { x: 560, y, size: 8, font: bold })
    page.drawText('Registro', { x: 650, y, size: 8, font: bold })
    page.drawText('Origen', { x: 760, y, size: 8, font: bold })
    y -= 12
    page.drawLine({
      start: { x: 32, y },
      end: { x: pageSize[0] - 32, y },
      thickness: 0.7,
      color: rgb(0.75, 0.8, 0.85),
    })
    y -= 12
  }

  addHeader()
  const rows = report.sessions.flatMap((session) =>
    session.roster.map((student) => ({
      date: session.dateKey,
      course: session.courseCode,
      student: `${student.studentCode} · ${student.studentName}`,
      status: student.status,
      markedAt: student.markedAt ?? '—',
      origin: student.origin ?? '—',
    })),
  )

  for (const row of rows) {
    if (y < 34) {
      page = pdf.addPage(pageSize)
      y = pageSize[1] - 42
      addHeader()
    }
    page.drawText(safePdfText(row.date), { x: 32, y, size: 7.5, font: regular })
    page.drawText(safePdfText(row.course).slice(0, 27), { x: 95, y, size: 7.5, font: regular })
    page.drawText(safePdfText(row.student).slice(0, 48), { x: 270, y, size: 7.5, font: regular })
    page.drawText(safePdfText(row.status), { x: 560, y, size: 7.5, font: regular })
    page.drawText(safePdfText(row.markedAt).slice(0, 18), { x: 650, y, size: 7.5, font: regular })
    page.drawText(safePdfText(row.origin), { x: 760, y, size: 7.5, font: regular })
    y -= 12
  }

  if (rows.length === 0) {
    page.drawText('No hay registros para los filtros seleccionados.', {
      x: 32,
      y,
      size: 9,
      font: regular,
      color: rgb(0.35, 0.4, 0.46),
    })
  }
  return pdf.save()
}
