'use client'

import {
  BadgeCheck,
  BookOpen,
  CalendarDays,
  GraduationCap,
  IdCard,
  Mail,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import type { StudentPanelSnapshot } from '@/shared/contracts/student'
import { formatDateKey } from '@/frontend/utils/format'
import { Badge, Card, EmptyState } from '@/frontend/modules/teacher/components/ui'
import { Avatar, InfoRow, isoDateKey } from './student-ui'

export function ProfileSection({ snapshot }: { snapshot: StudentPanelSnapshot }) {
  const profile = snapshot.profile

  if (!profile) {
    return (
      <Card title="Mi perfil" description="Datos de tu cuenta y matrícula">
        <EmptyState
          icon={UserRound}
          title="Perfil no disponible"
          message="No se pudo cargar tu perfil. Actualiza la página o contacta a administración."
        />
      </Card>
    )
  }

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-sm">
        <div className="h-24 bg-gradient-to-r from-[#102A43] via-[#1769AA] to-[#2f8ed6]" />
        <div className="flex flex-col gap-4 px-5 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="-mt-10 flex items-end gap-4">
            <Avatar name={profile.fullName} photoUrl={profile.photoUrl} size="lg" />
            <div className="pb-1">
              <h2 className="text-xl font-extrabold text-[#102A43]">{profile.fullName}</h2>
              <p className="mt-0.5 text-sm text-slate-500">{profile.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pb-1">
            <Badge tone="blue">
              <GraduationCap className="size-3.5" /> Estudiante
            </Badge>
            <Badge tone={profile.status === 'activo' ? 'green' : 'slate'}>{profile.status}</Badge>
            {profile.emailVerified && (
              <Badge tone="green">
                <BadgeCheck className="size-3.5" /> Correo verificado
              </Badge>
            )}
          </div>
        </div>
      </section>

      {!profile.hasAcademicProfile && (
        <div className="rounded-2xl border border-amber-100 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <p className="font-extrabold">Perfil académico pendiente</p>
          <p className="mt-1 leading-6">
            Administración aún no registró tu código de estudiante, programa ni matrícula. Los datos
            de la cuenta se muestran igualmente.
          </p>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Datos personales" description="Información de tu cuenta institucional">
          <dl>
            <InfoRow label="Nombre completo">{profile.fullName}</InfoRow>
            <InfoRow label="Correo electrónico">
              <span className="inline-flex items-center gap-1.5">
                <Mail className="size-3.5 text-slate-400" /> {profile.email}
              </span>
            </InfoRow>
            <InfoRow label="Código de estudiante">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <IdCard className="size-3.5 text-slate-400" /> {profile.code}
              </span>
            </InfoRow>
            <InfoRow label="Programa">{profile.program || 'No registrado'}</InfoRow>
            <InfoRow label="Estado de la cuenta">
              <Badge tone={profile.status === 'activo' ? 'green' : 'slate'}>{profile.status}</Badge>
            </InfoRow>
            <InfoRow label="Miembro desde">
              {formatDateKey(isoDateKey(profile.memberSince))}
            </InfoRow>
          </dl>
          <p className="mt-4 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-500">
            La fotografía se obtiene de tu cuenta de Firebase. La carga o edición de imagen se
            habilitará junto con Storage y App Check en una etapa posterior.
          </p>
        </Card>

        <Card
          title="Información de matrícula"
          description={`${snapshot.courses.length} matrícula(s) registrada(s)`}
        >
          {snapshot.courses.length === 0 ? (
            <EmptyState
              icon={BookOpen}
              title="Sin matrículas registradas"
              message="Cuando administración te matricule en un curso, verás aquí el periodo, la sección y la fecha de matrícula."
            />
          ) : (
            <ul className="space-y-2.5">
              {snapshot.courses.map((course) => (
                <li
                  key={course.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-extrabold text-[#102A43]">
                        {course.code} · {course.name}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {course.period || 'Periodo sin definir'}
                        {course.cycle ? ` · Ciclo ${course.cycle}` : ''}
                        {course.section ? ` · Sección ${course.section}` : ''}
                      </p>
                    </div>
                    <Badge tone={course.enrollmentStatus === 'activo' ? 'green' : 'red'}>
                      {course.enrollmentStatus}
                    </Badge>
                  </div>
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                    <CalendarDays className="size-3" /> Matriculado el{' '}
                    {formatDateKey(isoDateKey(course.enrolledAt))} · Docente: {course.teacherName}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-blue-100 bg-blue-50 px-4 py-3 text-xs leading-5 text-slate-600">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#1769AA]" />
        <p>
          Solo tú puedes consultar esta información. El rol, el código y la matrícula son
          administrados por la institución y no pueden modificarse desde este panel.
        </p>
      </div>
    </div>
  )
}
