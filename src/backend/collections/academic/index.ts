export { Attendances } from './attendances'
export { CalendarExceptions } from './calendar-exceptions'
export { Courses } from './courses'
export { Enrollments } from './enrollments'
export { QRCodes } from './qr-codes'
export { Schedules } from './schedules'
export { Sessions } from './sessions'
export { Students } from './students'
export { Teachers } from './teachers'

import { Attendances } from './attendances'
import { CalendarExceptions } from './calendar-exceptions'
import { Courses } from './courses'
import { Enrollments } from './enrollments'
import { QRCodes } from './qr-codes'
import { Schedules } from './schedules'
import { Sessions } from './sessions'
import { Students } from './students'
import { Teachers } from './teachers'

export const academicCollections = [
  Students,
  Teachers,
  Courses,
  Enrollments,
  Schedules,
  CalendarExceptions,
  Sessions,
  QRCodes,
  Attendances,
]
