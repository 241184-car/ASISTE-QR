'use client'

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit as limitTo,
  orderBy,
  query,
  where,
  type Firestore,
  type Query,
} from 'firebase/firestore'
import { getFirebaseClient } from '@/lib/firebase/client'
import {
  ATTENDANCE_SETTINGS_DOC,
  COLLECTIONS,
  SETTINGS_COLLECTION,
} from '@/shared/models/collections'
import type {
  AppNotification,
  AppUser,
  AttendanceRecord,
  AttendanceSettings,
  ClassSession,
  Course,
  Enrollment,
  Schedule,
  StudentProfile,
  TeacherProfile,
} from '@/shared/models/academic'
import {
  mapAppUser,
  mapAttendance,
  mapAttendanceSettings,
  mapClassSession,
  mapCourse,
  mapEnrollment,
  mapNotification,
  mapSchedule,
  mapStudent,
  mapTeacher,
} from './mappers'

type Mapper<T> = (id: string, data: unknown) => T | null

async function readDocument<T>(path: string, mapper: Mapper<T>): Promise<T | null> {
  const client = getFirebaseClient()
  if (!client) return null
  try {
    const snapshot = await getDoc(doc(client.firestore, path))
    return snapshot.exists() ? mapper(snapshot.id, snapshot.data()) : null
  } catch {
    return null
  }
}

async function readQuery<T>(build: (db: Firestore) => Query, mapper: Mapper<T>): Promise<T[]> {
  const client = getFirebaseClient()
  if (!client) return []
  try {
    const snapshot = await getDocs(build(client.firestore))
    return snapshot.docs
      .map((entry) => mapper(entry.id, entry.data()))
      .filter((value): value is T => value !== null)
  } catch {
    return []
  }
}

export function fetchUserProfile(uid: string): Promise<AppUser | null> {
  return readDocument(`${COLLECTIONS.users}/${uid}`, mapAppUser)
}

export function fetchStudentProfile(uid: string): Promise<StudentProfile | null> {
  return readDocument(`${COLLECTIONS.students}/${uid}`, mapStudent)
}

export function fetchTeacherProfile(uid: string): Promise<TeacherProfile | null> {
  return readDocument(`${COLLECTIONS.teachers}/${uid}`, mapTeacher)
}

export function fetchCourse(courseId: string): Promise<Course | null> {
  return readDocument(`${COLLECTIONS.courses}/${courseId}`, mapCourse)
}

export function fetchCoursesByTeacher(teacherUid: string): Promise<Course[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.courses),
        where('teacherUid', '==', teacherUid),
        orderBy('code'),
      ),
    mapCourse,
  )
}

export function fetchEnrollmentsByStudent(studentId: string): Promise<Enrollment[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.enrollments),
        where('studentId', '==', studentId),
        orderBy('courseId'),
      ),
    mapEnrollment,
  )
}

export function fetchEnrollmentsByCourse(courseId: string): Promise<Enrollment[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.enrollments),
        where('courseId', '==', courseId),
        orderBy('studentId'),
      ),
    mapEnrollment,
  )
}

export function fetchSchedulesByCourse(courseId: string): Promise<Schedule[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.schedules),
        where('courseId', '==', courseId),
        orderBy('dayOfWeek'),
        orderBy('startTime'),
      ),
    mapSchedule,
  )
}

export function fetchClassSession(sessionId: string): Promise<ClassSession | null> {
  return readDocument(`${COLLECTIONS.sessions}/${sessionId}`, mapClassSession)
}

export function fetchSessionsByCourse(courseId: string, max = 20): Promise<ClassSession[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.sessions),
        where('courseId', '==', courseId),
        orderBy('dateKey', 'desc'),
        limitTo(max),
      ),
    mapClassSession,
  )
}

export function fetchAttendanceBySession(sessionId: string): Promise<AttendanceRecord[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.attendance),
        where('sessionId', '==', sessionId),
        orderBy('markedAt'),
      ),
    mapAttendance,
  )
}

export function fetchAttendanceByStudent(studentId: string, max = 50): Promise<AttendanceRecord[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.attendance),
        where('studentId', '==', studentId),
        orderBy('markedAt', 'desc'),
        limitTo(max),
      ),
    mapAttendance,
  )
}

export function fetchNotifications(userUid: string, max = 30): Promise<AppNotification[]> {
  return readQuery(
    (db) =>
      query(
        collection(db, COLLECTIONS.notifications),
        where('userUid', '==', userUid),
        orderBy('createdAt', 'desc'),
        limitTo(max),
      ),
    mapNotification,
  )
}

export function fetchAttendanceSettings(): Promise<AttendanceSettings | null> {
  return readDocument(`${SETTINGS_COLLECTION}/${ATTENDANCE_SETTINGS_DOC}`, (_id, data) =>
    mapAttendanceSettings(data),
  )
}
