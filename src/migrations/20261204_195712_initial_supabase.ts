import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
  CREATE SCHEMA IF NOT EXISTS "asiste_qr";
  CREATE TYPE "asiste_qr"."_locales" AS ENUM('en');
  CREATE TYPE "asiste_qr"."enum_users_role" AS ENUM('administrador', 'docente', 'estudiante');
  CREATE TYPE "asiste_qr"."enum_users_status" AS ENUM('activo', 'inactivo', 'suspendido');
  CREATE TYPE "asiste_qr"."enum__users_v_version_role" AS ENUM('administrador', 'docente', 'estudiante');
  CREATE TYPE "asiste_qr"."enum__users_v_version_status" AS ENUM('activo', 'inactivo', 'suspendido');
  CREATE TYPE "asiste_qr"."enum_estudiantes_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum__estudiantes_v_version_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum_docentes_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum__docentes_v_version_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum_cursos_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum__cursos_v_version_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum_matriculas_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum__matriculas_v_version_status" AS ENUM('activo', 'inactivo');
  CREATE TYPE "asiste_qr"."enum_horarios_day" AS ENUM('lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado');
  CREATE TYPE "asiste_qr"."enum__horarios_v_version_day" AS ENUM('lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado');
  CREATE TYPE "asiste_qr"."enum_calendario_academico_kind" AS ENUM('feriado', 'cancelacion', 'suspension', 'cambio_horario');
  CREATE TYPE "asiste_qr"."enum__calendario_academico_v_version_kind" AS ENUM('feriado', 'cancelacion', 'suspension', 'cambio_horario');
  CREATE TYPE "asiste_qr"."enum_sesiones_status" AS ENUM('programada', 'activa', 'cerrada', 'cancelada', 'suspendida', 'error');
  CREATE TYPE "asiste_qr"."enum_sesiones_source" AS ENUM('automatico', 'manual');
  CREATE TYPE "asiste_qr"."enum_sesiones_automation_status" AS ENUM('pendiente', 'preparada', 'activa', 'completada', 'omitida', 'error');
  CREATE TYPE "asiste_qr"."enum__sesiones_v_version_status" AS ENUM('programada', 'activa', 'cerrada', 'cancelada', 'suspendida', 'error');
  CREATE TYPE "asiste_qr"."enum__sesiones_v_version_source" AS ENUM('automatico', 'manual');
  CREATE TYPE "asiste_qr"."enum__sesiones_v_version_automation_status" AS ENUM('pendiente', 'preparada', 'activa', 'completada', 'omitida', 'error');
  CREATE TYPE "asiste_qr"."enum_asistencias_attendance_status" AS ENUM('presente', 'tardanza', 'ausente', 'justificado');
  CREATE TYPE "asiste_qr"."enum__asistencias_v_version_attendance_status" AS ENUM('presente', 'tardanza', 'ausente', 'justificado');
  CREATE TYPE "asiste_qr"."enum_eventos_status" AS ENUM('programado', 'activo', 'cerrado', 'cancelado');
  CREATE TYPE "asiste_qr"."enum__eventos_v_version_status" AS ENUM('programado', 'activo', 'cerrado', 'cancelado');
  CREATE TYPE "asiste_qr"."enum_inscripciones_eventos_status" AS ENUM('inscrito', 'presente', 'ausente');
  CREATE TYPE "asiste_qr"."enum__inscripciones_eventos_v_version_status" AS ENUM('inscrito', 'presente', 'ausente');
  CREATE TYPE "asiste_qr"."enum_notificaciones_type" AS ENUM('informacion', 'exito', 'advertencia', 'alerta');
  CREATE TYPE "asiste_qr"."enum__notificaciones_v_version_type" AS ENUM('informacion', 'exito', 'advertencia', 'alerta');
  CREATE TYPE "asiste_qr"."enum_automatizaciones_kind" AS ENUM('detectar_horarios', 'renovar_qr', 'cerrar_sesiones', 'generar_alertas');
  CREATE TYPE "asiste_qr"."enum__automatizaciones_v_version_kind" AS ENUM('detectar_horarios', 'renovar_qr', 'cerrar_sesiones', 'generar_alertas');
  CREATE TYPE "asiste_qr"."enum_payload_jobs_log_task_slug" AS ENUM('inline', 'process-attendance');
  CREATE TYPE "asiste_qr"."enum_payload_jobs_log_state" AS ENUM('failed', 'succeeded');
  CREATE TYPE "asiste_qr"."enum_payload_jobs_log_parent_task_slug" AS ENUM('inline', 'process-attendance');
  CREATE TYPE "asiste_qr"."enum_payload_jobs_task_slug" AS ENUM('inline', 'process-attendance');
  CREATE TYPE "asiste_qr"."enum_payload_llm_instructions_entity_type" AS ENUM('collection', 'global');
  CREATE TYPE "asiste_qr"."enum_attendance_settings_timezone" AS ENUM('America/Lima');
  CREATE TYPE "asiste_qr"."enum__attendance_settings_v_version_timezone" AS ENUM('America/Lima');
  CREATE TABLE "asiste_qr"."admins_sessions" (
  	"_order" integer NOT NULL,
  	"_parent_id" uuid NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"created_at" timestamp(3) with time zone,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"refresh_count" numeric,
  	"refreshed_at" timestamp(3) with time zone,
  	"label" varchar,
  	"type" varchar,
  	"metadata" jsonb
  );
  
  CREATE TABLE "asiste_qr"."admins" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "asiste_qr"."admins_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."users" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"full_name" varchar NOT NULL,
  	"role" "asiste_qr"."enum_users_role" DEFAULT 'estudiante' NOT NULL,
  	"status" "asiste_qr"."enum_users_status" DEFAULT 'activo' NOT NULL,
  	"last_access" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"email" varchar NOT NULL,
  	"reset_password_token" varchar,
  	"reset_password_expiration" timestamp(3) with time zone,
  	"salt" varchar,
  	"hash" varchar,
  	"reset_password_requested_at" timestamp(3) with time zone,
  	"login_attempts" numeric DEFAULT 0,
  	"lock_until" timestamp(3) with time zone
  );
  
  CREATE TABLE "asiste_qr"."users_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_users_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_full_name" varchar NOT NULL,
  	"version_role" "asiste_qr"."enum__users_v_version_role" DEFAULT 'estudiante' NOT NULL,
  	"version_status" "asiste_qr"."enum__users_v_version_status" DEFAULT 'activo' NOT NULL,
  	"version_last_access" timestamp(3) with time zone,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version_email" varchar NOT NULL,
  	"version_reset_password_token" varchar,
  	"version_reset_password_expiration" timestamp(3) with time zone,
  	"version_salt" varchar,
  	"version_hash" varchar,
  	"version_reset_password_requested_at" timestamp(3) with time zone,
  	"version_login_attempts" numeric DEFAULT 0,
  	"version_lock_until" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_users_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."estudiantes" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"user_id" uuid NOT NULL,
  	"student_code" varchar NOT NULL,
  	"dni" varchar NOT NULL,
  	"first_names" varchar NOT NULL,
  	"last_names" varchar NOT NULL,
  	"phone" varchar,
  	"school" varchar DEFAULT 'Ingeniería Informática y de Sistemas' NOT NULL,
  	"cycle" numeric NOT NULL,
  	"status" "asiste_qr"."enum_estudiantes_status" DEFAULT 'activo' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."estudiantes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_estudiantes_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_user_id" uuid NOT NULL,
  	"version_student_code" varchar NOT NULL,
  	"version_dni" varchar NOT NULL,
  	"version_first_names" varchar NOT NULL,
  	"version_last_names" varchar NOT NULL,
  	"version_phone" varchar,
  	"version_school" varchar DEFAULT 'Ingeniería Informática y de Sistemas' NOT NULL,
  	"version_cycle" numeric NOT NULL,
  	"version_status" "asiste_qr"."enum__estudiantes_v_version_status" DEFAULT 'activo' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_estudiantes_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."docentes" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"user_id" uuid NOT NULL,
  	"teacher_code" varchar NOT NULL,
  	"dni" varchar NOT NULL,
  	"first_names" varchar NOT NULL,
  	"last_names" varchar NOT NULL,
  	"specialty" varchar NOT NULL,
  	"phone" varchar,
  	"status" "asiste_qr"."enum_docentes_status" DEFAULT 'activo' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."docentes_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_docentes_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_user_id" uuid NOT NULL,
  	"version_teacher_code" varchar NOT NULL,
  	"version_dni" varchar NOT NULL,
  	"version_first_names" varchar NOT NULL,
  	"version_last_names" varchar NOT NULL,
  	"version_specialty" varchar NOT NULL,
  	"version_phone" varchar,
  	"version_status" "asiste_qr"."enum__docentes_v_version_status" DEFAULT 'activo' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_docentes_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."cursos" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"code" varchar NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"teacher_id" uuid NOT NULL,
  	"academic_period" varchar NOT NULL,
  	"cycle" numeric NOT NULL,
  	"section" varchar NOT NULL,
  	"status" "asiste_qr"."enum_cursos_status" DEFAULT 'activo' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."cursos_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_cursos_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_code" varchar NOT NULL,
  	"version_name" varchar NOT NULL,
  	"version_description" varchar,
  	"version_teacher_id" uuid NOT NULL,
  	"version_academic_period" varchar NOT NULL,
  	"version_cycle" numeric NOT NULL,
  	"version_section" varchar NOT NULL,
  	"version_status" "asiste_qr"."enum__cursos_v_version_status" DEFAULT 'activo' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_cursos_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."matriculas" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar NOT NULL,
  	"student_id" uuid NOT NULL,
  	"course_id" uuid NOT NULL,
  	"period" varchar NOT NULL,
  	"enrolled_at" timestamp(3) with time zone NOT NULL,
  	"status" "asiste_qr"."enum_matriculas_status" DEFAULT 'activo' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."matriculas_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_matriculas_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_key" varchar NOT NULL,
  	"version_student_id" uuid NOT NULL,
  	"version_course_id" uuid NOT NULL,
  	"version_period" varchar NOT NULL,
  	"version_enrolled_at" timestamp(3) with time zone NOT NULL,
  	"version_status" "asiste_qr"."enum__matriculas_v_version_status" DEFAULT 'activo' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_matriculas_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."horarios" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"course_id" uuid NOT NULL,
  	"teacher_id" uuid NOT NULL,
  	"day" "asiste_qr"."enum_horarios_day" NOT NULL,
  	"start_time" varchar NOT NULL,
  	"end_time" varchar NOT NULL,
  	"classroom" varchar NOT NULL,
  	"academic_period" varchar NOT NULL,
  	"automatic" boolean DEFAULT true,
  	"valid_from" timestamp(3) with time zone,
  	"valid_until" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."horarios_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_horarios_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_course_id" uuid NOT NULL,
  	"version_teacher_id" uuid NOT NULL,
  	"version_day" "asiste_qr"."enum__horarios_v_version_day" NOT NULL,
  	"version_start_time" varchar NOT NULL,
  	"version_end_time" varchar NOT NULL,
  	"version_classroom" varchar NOT NULL,
  	"version_academic_period" varchar NOT NULL,
  	"version_automatic" boolean DEFAULT true,
  	"version_valid_from" timestamp(3) with time zone,
  	"version_valid_until" timestamp(3) with time zone,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_horarios_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."calendario_academico" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"date" timestamp(3) with time zone NOT NULL,
  	"kind" "asiste_qr"."enum_calendario_academico_kind" NOT NULL,
  	"reason" varchar NOT NULL,
  	"course_id" uuid,
  	"schedule_id" uuid,
  	"override_start_time" varchar,
  	"override_end_time" varchar,
  	"active" boolean DEFAULT true NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."calendario_academico_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_calendario_academico_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_date" timestamp(3) with time zone NOT NULL,
  	"version_kind" "asiste_qr"."enum__calendario_academico_v_version_kind" NOT NULL,
  	"version_reason" varchar NOT NULL,
  	"version_course_id" uuid,
  	"version_schedule_id" uuid,
  	"version_override_start_time" varchar,
  	"version_override_end_time" varchar,
  	"version_active" boolean DEFAULT true NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_calendario_academico_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."sesiones" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"title" varchar NOT NULL,
  	"course_id" uuid NOT NULL,
  	"schedule_id" uuid,
  	"teacher_id" uuid NOT NULL,
  	"starts_at" timestamp(3) with time zone NOT NULL,
  	"ends_at" timestamp(3) with time zone NOT NULL,
  	"status" "asiste_qr"."enum_sesiones_status" DEFAULT 'programada' NOT NULL,
  	"tolerance_minutes" numeric DEFAULT 10 NOT NULL,
  	"late_minutes" numeric DEFAULT 10,
  	"qr_lifetime_seconds" numeric DEFAULT 30 NOT NULL,
  	"automation_key" varchar,
  	"source" "asiste_qr"."enum_sesiones_source" DEFAULT 'manual',
  	"automation_status" "asiste_qr"."enum_sesiones_automation_status" DEFAULT 'pendiente',
  	"present_until" timestamp(3) with time zone,
  	"registration_closes_at" timestamp(3) with time zone,
  	"prepared_at" timestamp(3) with time zone,
  	"activated_at" timestamp(3) with time zone,
  	"closed_at" timestamp(3) with time zone,
  	"automation_error" varchar,
  	"summary" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."sesiones_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_sesiones_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_title" varchar NOT NULL,
  	"version_course_id" uuid NOT NULL,
  	"version_schedule_id" uuid,
  	"version_teacher_id" uuid NOT NULL,
  	"version_starts_at" timestamp(3) with time zone NOT NULL,
  	"version_ends_at" timestamp(3) with time zone NOT NULL,
  	"version_status" "asiste_qr"."enum__sesiones_v_version_status" DEFAULT 'programada' NOT NULL,
  	"version_tolerance_minutes" numeric DEFAULT 10 NOT NULL,
  	"version_late_minutes" numeric DEFAULT 10,
  	"version_qr_lifetime_seconds" numeric DEFAULT 30 NOT NULL,
  	"version_automation_key" varchar,
  	"version_source" "asiste_qr"."enum__sesiones_v_version_source" DEFAULT 'manual',
  	"version_automation_status" "asiste_qr"."enum__sesiones_v_version_automation_status" DEFAULT 'pendiente',
  	"version_present_until" timestamp(3) with time zone,
  	"version_registration_closes_at" timestamp(3) with time zone,
  	"version_prepared_at" timestamp(3) with time zone,
  	"version_activated_at" timestamp(3) with time zone,
  	"version_closed_at" timestamp(3) with time zone,
  	"version_automation_error" varchar,
  	"version_summary" jsonb,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_sesiones_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."codigos_qr" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"session_id" uuid NOT NULL,
  	"token" varchar NOT NULL,
  	"expires_at" timestamp(3) with time zone NOT NULL,
  	"active" boolean DEFAULT true NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."codigos_qr_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_codigos_qr_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_session_id" uuid NOT NULL,
  	"version_token" varchar NOT NULL,
  	"version_expires_at" timestamp(3) with time zone NOT NULL,
  	"version_active" boolean DEFAULT true NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_codigos_qr_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."asistencias" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar NOT NULL,
  	"student_id" uuid NOT NULL,
  	"session_id" uuid NOT NULL,
  	"registered_at" timestamp(3) with time zone NOT NULL,
  	"attendance_status" "asiste_qr"."enum_asistencias_attendance_status" NOT NULL,
  	"validation_id" varchar NOT NULL,
  	"technical" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."asistencias_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_asistencias_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_key" varchar NOT NULL,
  	"version_student_id" uuid NOT NULL,
  	"version_session_id" uuid NOT NULL,
  	"version_registered_at" timestamp(3) with time zone NOT NULL,
  	"version_attendance_status" "asiste_qr"."enum__asistencias_v_version_attendance_status" NOT NULL,
  	"version_validation_id" varchar NOT NULL,
  	"version_technical" jsonb,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_asistencias_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."eventos" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"starts_at" timestamp(3) with time zone NOT NULL,
  	"ends_at" timestamp(3) with time zone NOT NULL,
  	"venue" varchar NOT NULL,
  	"capacity" numeric NOT NULL,
  	"status" "asiste_qr"."enum_eventos_status" DEFAULT 'programado' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."eventos_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_eventos_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_name" varchar NOT NULL,
  	"version_description" varchar,
  	"version_starts_at" timestamp(3) with time zone NOT NULL,
  	"version_ends_at" timestamp(3) with time zone NOT NULL,
  	"version_venue" varchar NOT NULL,
  	"version_capacity" numeric NOT NULL,
  	"version_status" "asiste_qr"."enum__eventos_v_version_status" DEFAULT 'programado' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_eventos_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."inscripciones_eventos" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar NOT NULL,
  	"event_id" uuid NOT NULL,
  	"participant_id" uuid NOT NULL,
  	"registered_at" timestamp(3) with time zone NOT NULL,
  	"checked_in_at" timestamp(3) with time zone,
  	"status" "asiste_qr"."enum_inscripciones_eventos_status" DEFAULT 'inscrito' NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."inscripciones_eventos_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_inscripciones_eventos_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_key" varchar NOT NULL,
  	"version_event_id" uuid NOT NULL,
  	"version_participant_id" uuid NOT NULL,
  	"version_registered_at" timestamp(3) with time zone NOT NULL,
  	"version_checked_in_at" timestamp(3) with time zone,
  	"version_status" "asiste_qr"."enum__inscripciones_eventos_v_version_status" DEFAULT 'inscrito' NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_inscripciones_eventos_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."notificaciones" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"recipient_id" uuid NOT NULL,
  	"title" varchar NOT NULL,
  	"message" varchar NOT NULL,
  	"type" "asiste_qr"."enum_notificaciones_type" DEFAULT 'informacion' NOT NULL,
  	"read" boolean DEFAULT false,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."notificaciones_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_notificaciones_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_recipient_id" uuid NOT NULL,
  	"version_title" varchar NOT NULL,
  	"version_message" varchar NOT NULL,
  	"version_type" "asiste_qr"."enum__notificaciones_v_version_type" DEFAULT 'informacion' NOT NULL,
  	"version_read" boolean DEFAULT false,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_notificaciones_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."automatizaciones" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"name" varchar NOT NULL,
  	"kind" "asiste_qr"."enum_automatizaciones_kind" NOT NULL,
  	"enabled" boolean DEFAULT true,
  	"cron" varchar DEFAULT '0 * * * * *' NOT NULL,
  	"last_run_at" timestamp(3) with time zone,
  	"last_result" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."automatizaciones_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_automatizaciones_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_name" varchar NOT NULL,
  	"version_kind" "asiste_qr"."enum__automatizaciones_v_version_kind" NOT NULL,
  	"version_enabled" boolean DEFAULT true,
  	"version_cron" varchar DEFAULT '0 * * * * *' NOT NULL,
  	"version_last_run_at" timestamp(3) with time zone,
  	"version_last_result" jsonb,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_automatizaciones_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."auditoria" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"actor_id" uuid,
  	"action" varchar NOT NULL,
  	"resource" varchar NOT NULL,
  	"resource_id" varchar,
  	"details" jsonb,
  	"ip" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."auditoria_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_auditoria_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_actor_id" uuid,
  	"version_action" varchar NOT NULL,
  	"version_resource" varchar NOT NULL,
  	"version_resource_id" varchar,
  	"version_details" jsonb,
  	"version_ip" varchar,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_auditoria_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."media" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"alt" varchar NOT NULL,
  	"_h_folders_id" uuid,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"url" varchar,
  	"thumbnail_u_r_l" varchar,
  	"filename" varchar,
  	"mime_type" varchar,
  	"filesize" numeric,
  	"width" numeric,
  	"height" numeric,
  	"_stored" boolean,
  	"_transforms" jsonb,
  	"original_filename" varchar,
  	"original_url" varchar,
  	"original_mime_type" varchar,
  	"original_filesize" numeric,
  	"original_width" numeric,
  	"original_height" numeric,
  	"original_prefix" varchar,
  	"original__objectkey" varchar,
  	"original__stored" boolean,
  	"focal_x" numeric,
  	"focal_y" numeric
  );
  
  CREATE TABLE "asiste_qr"."media_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"tags_id" uuid,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_media_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version_alt" varchar NOT NULL,
  	"version__h_folders_id" uuid,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"version_url" varchar,
  	"version_thumbnail_u_r_l" varchar,
  	"version_filename" varchar,
  	"version_mime_type" varchar,
  	"version_filesize" numeric,
  	"version_width" numeric,
  	"version_height" numeric,
  	"version__stored" boolean,
  	"version__transforms" jsonb,
  	"version_original_filename" varchar,
  	"version_original_url" varchar,
  	"version_original_mime_type" varchar,
  	"version_original_filesize" numeric,
  	"version_original_width" numeric,
  	"version_original_height" numeric,
  	"version_original_prefix" varchar,
  	"version_original__objectkey" varchar,
  	"version_original__stored" boolean,
  	"version_focal_x" numeric,
  	"version_focal_y" numeric,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_media_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"tags_id" uuid,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."folders" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"_h_folders_id" uuid,
  	"name" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."folders_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_folders_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version__h_folders_id" uuid,
  	"version_name" varchar NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_folders_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."tags" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"_h_tags_id" uuid,
  	"name" varchar NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."tags_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_tags_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"parent_id" uuid,
  	"version__h_tags_id" uuid,
  	"version_name" varchar NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_tags_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."payload_kv" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar NOT NULL,
  	"data" jsonb NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_jobs_log" (
  	"_order" integer NOT NULL,
  	"_parent_id" uuid NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"executed_at" timestamp(3) with time zone NOT NULL,
  	"completed_at" timestamp(3) with time zone NOT NULL,
  	"task_slug" "asiste_qr"."enum_payload_jobs_log_task_slug" NOT NULL,
  	"task_i_d" varchar NOT NULL,
  	"input" jsonb NOT NULL,
  	"output" jsonb,
  	"state" "asiste_qr"."enum_payload_jobs_log_state" NOT NULL,
  	"error" jsonb,
  	"parent_task_slug" "asiste_qr"."enum_payload_jobs_log_parent_task_slug",
  	"parent_task_i_d" varchar
  );
  
  CREATE TABLE "asiste_qr"."payload_jobs" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"input" jsonb,
  	"meta" jsonb,
  	"completed_at" timestamp(3) with time zone,
  	"total_tried" numeric DEFAULT 0,
  	"has_error" boolean DEFAULT false,
  	"error" jsonb,
  	"task_slug" "asiste_qr"."enum_payload_jobs_task_slug",
  	"queue" varchar DEFAULT 'default',
  	"wait_until" timestamp(3) with time zone,
  	"processing_until" timestamp(3) with time zone,
  	"processing_token" varchar,
  	"concurrency_key" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_locked_documents" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"global_slug" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_locked_documents_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid,
  	"estudiantes_id" uuid,
  	"docentes_id" uuid,
  	"cursos_id" uuid,
  	"matriculas_id" uuid,
  	"horarios_id" uuid,
  	"calendario_academico_id" uuid,
  	"sesiones_id" uuid,
  	"codigos_qr_id" uuid,
  	"asistencias_id" uuid,
  	"eventos_id" uuid,
  	"inscripciones_eventos_id" uuid,
  	"notificaciones_id" uuid,
  	"automatizaciones_id" uuid,
  	"auditoria_id" uuid,
  	"media_id" uuid,
  	"folders_id" uuid,
  	"tags_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."payload_preferences" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"key" varchar,
  	"value" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_preferences_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."payload_migrations" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"name" varchar,
  	"batch" numeric,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_llm_instructions" (
  	"id" varchar PRIMARY KEY NOT NULL,
  	"entity_slug" varchar NOT NULL,
  	"entity_type" "asiste_qr"."enum_payload_llm_instructions_entity_type" NOT NULL,
  	"additional_instructions" jsonb,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."payload_llm_instructions_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" varchar NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."attendance_settings" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"timezone" "asiste_qr"."enum_attendance_settings_timezone" DEFAULT 'America/Lima' NOT NULL,
  	"present_minutes" numeric DEFAULT 10 NOT NULL,
  	"late_minutes" numeric DEFAULT 10 NOT NULL,
  	"qr_lifetime_seconds" numeric DEFAULT 30 NOT NULL,
  	"preparation_lead_minutes" numeric DEFAULT 10 NOT NULL,
  	"automation_enabled" boolean DEFAULT true NOT NULL,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  CREATE TABLE "asiste_qr"."attendance_settings_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."_attendance_settings_v" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"version_timezone" "asiste_qr"."enum__attendance_settings_v_version_timezone" DEFAULT 'America/Lima' NOT NULL,
  	"version_present_minutes" numeric DEFAULT 10 NOT NULL,
  	"version_late_minutes" numeric DEFAULT 10 NOT NULL,
  	"version_qr_lifetime_seconds" numeric DEFAULT 30 NOT NULL,
  	"version_preparation_lead_minutes" numeric DEFAULT 10 NOT NULL,
  	"version_automation_enabled" boolean DEFAULT true NOT NULL,
  	"version_updated_at" timestamp(3) with time zone,
  	"version_created_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "asiste_qr"."_attendance_settings_v_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" uuid NOT NULL,
  	"path" varchar NOT NULL,
  	"admins_id" uuid,
  	"users_id" uuid
  );
  
  CREATE TABLE "asiste_qr"."payload_jobs_stats" (
  	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  	"stats" jsonb,
  	"updated_at" timestamp(3) with time zone,
  	"created_at" timestamp(3) with time zone
  );
  
  ALTER TABLE "asiste_qr"."admins_sessions" ADD CONSTRAINT "admins_sessions_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."admins_rels" ADD CONSTRAINT "admins_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."admins_rels" ADD CONSTRAINT "admins_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."admins_rels" ADD CONSTRAINT "admins_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."users_rels" ADD CONSTRAINT "users_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."users_rels" ADD CONSTRAINT "users_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."users_rels" ADD CONSTRAINT "users_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_users_v" ADD CONSTRAINT "_users_v_parent_id_users_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_users_v_rels" ADD CONSTRAINT "_users_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_users_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_users_v_rels" ADD CONSTRAINT "_users_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_users_v_rels" ADD CONSTRAINT "_users_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."estudiantes" ADD CONSTRAINT "estudiantes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."estudiantes_rels" ADD CONSTRAINT "estudiantes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."estudiantes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."estudiantes_rels" ADD CONSTRAINT "estudiantes_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."estudiantes_rels" ADD CONSTRAINT "estudiantes_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_estudiantes_v" ADD CONSTRAINT "_estudiantes_v_parent_id_estudiantes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."estudiantes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_estudiantes_v" ADD CONSTRAINT "_estudiantes_v_version_user_id_users_id_fk" FOREIGN KEY ("version_user_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_estudiantes_v_rels" ADD CONSTRAINT "_estudiantes_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_estudiantes_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_estudiantes_v_rels" ADD CONSTRAINT "_estudiantes_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_estudiantes_v_rels" ADD CONSTRAINT "_estudiantes_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."docentes" ADD CONSTRAINT "docentes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."docentes_rels" ADD CONSTRAINT "docentes_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."docentes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."docentes_rels" ADD CONSTRAINT "docentes_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."docentes_rels" ADD CONSTRAINT "docentes_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_docentes_v" ADD CONSTRAINT "_docentes_v_parent_id_docentes_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."docentes"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_docentes_v" ADD CONSTRAINT "_docentes_v_version_user_id_users_id_fk" FOREIGN KEY ("version_user_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_docentes_v_rels" ADD CONSTRAINT "_docentes_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_docentes_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_docentes_v_rels" ADD CONSTRAINT "_docentes_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_docentes_v_rels" ADD CONSTRAINT "_docentes_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."cursos" ADD CONSTRAINT "cursos_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."cursos_rels" ADD CONSTRAINT "cursos_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."cursos_rels" ADD CONSTRAINT "cursos_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."cursos_rels" ADD CONSTRAINT "cursos_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_cursos_v" ADD CONSTRAINT "_cursos_v_parent_id_cursos_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_cursos_v" ADD CONSTRAINT "_cursos_v_version_teacher_id_users_id_fk" FOREIGN KEY ("version_teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_cursos_v_rels" ADD CONSTRAINT "_cursos_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_cursos_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_cursos_v_rels" ADD CONSTRAINT "_cursos_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_cursos_v_rels" ADD CONSTRAINT "_cursos_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."matriculas" ADD CONSTRAINT "matriculas_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."matriculas" ADD CONSTRAINT "matriculas_course_id_cursos_id_fk" FOREIGN KEY ("course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."matriculas_rels" ADD CONSTRAINT "matriculas_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."matriculas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."matriculas_rels" ADD CONSTRAINT "matriculas_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."matriculas_rels" ADD CONSTRAINT "matriculas_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v" ADD CONSTRAINT "_matriculas_v_parent_id_matriculas_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."matriculas"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v" ADD CONSTRAINT "_matriculas_v_version_student_id_users_id_fk" FOREIGN KEY ("version_student_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v" ADD CONSTRAINT "_matriculas_v_version_course_id_cursos_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v_rels" ADD CONSTRAINT "_matriculas_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_matriculas_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v_rels" ADD CONSTRAINT "_matriculas_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_matriculas_v_rels" ADD CONSTRAINT "_matriculas_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."horarios" ADD CONSTRAINT "horarios_course_id_cursos_id_fk" FOREIGN KEY ("course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."horarios" ADD CONSTRAINT "horarios_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."horarios_rels" ADD CONSTRAINT "horarios_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."horarios_rels" ADD CONSTRAINT "horarios_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."horarios_rels" ADD CONSTRAINT "horarios_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v" ADD CONSTRAINT "_horarios_v_parent_id_horarios_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v" ADD CONSTRAINT "_horarios_v_version_course_id_cursos_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v" ADD CONSTRAINT "_horarios_v_version_teacher_id_users_id_fk" FOREIGN KEY ("version_teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v_rels" ADD CONSTRAINT "_horarios_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_horarios_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v_rels" ADD CONSTRAINT "_horarios_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_horarios_v_rels" ADD CONSTRAINT "_horarios_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."calendario_academico" ADD CONSTRAINT "calendario_academico_course_id_cursos_id_fk" FOREIGN KEY ("course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."calendario_academico" ADD CONSTRAINT "calendario_academico_schedule_id_horarios_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."calendario_academico_rels" ADD CONSTRAINT "calendario_academico_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."calendario_academico"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."calendario_academico_rels" ADD CONSTRAINT "calendario_academico_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."calendario_academico_rels" ADD CONSTRAINT "calendario_academico_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v" ADD CONSTRAINT "_calendario_academico_v_parent_id_calendario_academico_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."calendario_academico"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v" ADD CONSTRAINT "_calendario_academico_v_version_course_id_cursos_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v" ADD CONSTRAINT "_calendario_academico_v_version_schedule_id_horarios_id_fk" FOREIGN KEY ("version_schedule_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v_rels" ADD CONSTRAINT "_calendario_academico_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_calendario_academico_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v_rels" ADD CONSTRAINT "_calendario_academico_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_calendario_academico_v_rels" ADD CONSTRAINT "_calendario_academico_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones" ADD CONSTRAINT "sesiones_course_id_cursos_id_fk" FOREIGN KEY ("course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones" ADD CONSTRAINT "sesiones_schedule_id_horarios_id_fk" FOREIGN KEY ("schedule_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones" ADD CONSTRAINT "sesiones_teacher_id_users_id_fk" FOREIGN KEY ("teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones_rels" ADD CONSTRAINT "sesiones_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones_rels" ADD CONSTRAINT "sesiones_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."sesiones_rels" ADD CONSTRAINT "sesiones_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v" ADD CONSTRAINT "_sesiones_v_parent_id_sesiones_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v" ADD CONSTRAINT "_sesiones_v_version_course_id_cursos_id_fk" FOREIGN KEY ("version_course_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v" ADD CONSTRAINT "_sesiones_v_version_schedule_id_horarios_id_fk" FOREIGN KEY ("version_schedule_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v" ADD CONSTRAINT "_sesiones_v_version_teacher_id_users_id_fk" FOREIGN KEY ("version_teacher_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v_rels" ADD CONSTRAINT "_sesiones_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_sesiones_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v_rels" ADD CONSTRAINT "_sesiones_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_sesiones_v_rels" ADD CONSTRAINT "_sesiones_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."codigos_qr" ADD CONSTRAINT "codigos_qr_session_id_sesiones_id_fk" FOREIGN KEY ("session_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."codigos_qr_rels" ADD CONSTRAINT "codigos_qr_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."codigos_qr"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."codigos_qr_rels" ADD CONSTRAINT "codigos_qr_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."codigos_qr_rels" ADD CONSTRAINT "codigos_qr_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_codigos_qr_v" ADD CONSTRAINT "_codigos_qr_v_parent_id_codigos_qr_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."codigos_qr"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_codigos_qr_v" ADD CONSTRAINT "_codigos_qr_v_version_session_id_sesiones_id_fk" FOREIGN KEY ("version_session_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_codigos_qr_v_rels" ADD CONSTRAINT "_codigos_qr_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_codigos_qr_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_codigos_qr_v_rels" ADD CONSTRAINT "_codigos_qr_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_codigos_qr_v_rels" ADD CONSTRAINT "_codigos_qr_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."asistencias" ADD CONSTRAINT "asistencias_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."asistencias" ADD CONSTRAINT "asistencias_session_id_sesiones_id_fk" FOREIGN KEY ("session_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."asistencias_rels" ADD CONSTRAINT "asistencias_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."asistencias"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."asistencias_rels" ADD CONSTRAINT "asistencias_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."asistencias_rels" ADD CONSTRAINT "asistencias_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v" ADD CONSTRAINT "_asistencias_v_parent_id_asistencias_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."asistencias"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v" ADD CONSTRAINT "_asistencias_v_version_student_id_users_id_fk" FOREIGN KEY ("version_student_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v" ADD CONSTRAINT "_asistencias_v_version_session_id_sesiones_id_fk" FOREIGN KEY ("version_session_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v_rels" ADD CONSTRAINT "_asistencias_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_asistencias_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v_rels" ADD CONSTRAINT "_asistencias_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_asistencias_v_rels" ADD CONSTRAINT "_asistencias_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."eventos_rels" ADD CONSTRAINT "eventos_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."eventos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."eventos_rels" ADD CONSTRAINT "eventos_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."eventos_rels" ADD CONSTRAINT "eventos_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_eventos_v" ADD CONSTRAINT "_eventos_v_parent_id_eventos_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."eventos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_eventos_v_rels" ADD CONSTRAINT "_eventos_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_eventos_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_eventos_v_rels" ADD CONSTRAINT "_eventos_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_eventos_v_rels" ADD CONSTRAINT "_eventos_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."inscripciones_eventos" ADD CONSTRAINT "inscripciones_eventos_event_id_eventos_id_fk" FOREIGN KEY ("event_id") REFERENCES "asiste_qr"."eventos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."inscripciones_eventos" ADD CONSTRAINT "inscripciones_eventos_participant_id_users_id_fk" FOREIGN KEY ("participant_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."inscripciones_eventos_rels" ADD CONSTRAINT "inscripciones_eventos_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."inscripciones_eventos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."inscripciones_eventos_rels" ADD CONSTRAINT "inscripciones_eventos_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."inscripciones_eventos_rels" ADD CONSTRAINT "inscripciones_eventos_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v" ADD CONSTRAINT "_inscripciones_eventos_v_parent_id_inscripciones_eventos_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."inscripciones_eventos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v" ADD CONSTRAINT "_inscripciones_eventos_v_version_event_id_eventos_id_fk" FOREIGN KEY ("version_event_id") REFERENCES "asiste_qr"."eventos"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v" ADD CONSTRAINT "_inscripciones_eventos_v_version_participant_id_users_id_fk" FOREIGN KEY ("version_participant_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v_rels" ADD CONSTRAINT "_inscripciones_eventos_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_inscripciones_eventos_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v_rels" ADD CONSTRAINT "_inscripciones_eventos_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_inscripciones_eventos_v_rels" ADD CONSTRAINT "_inscripciones_eventos_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."notificaciones" ADD CONSTRAINT "notificaciones_recipient_id_users_id_fk" FOREIGN KEY ("recipient_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."notificaciones_rels" ADD CONSTRAINT "notificaciones_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."notificaciones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."notificaciones_rels" ADD CONSTRAINT "notificaciones_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."notificaciones_rels" ADD CONSTRAINT "notificaciones_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_notificaciones_v" ADD CONSTRAINT "_notificaciones_v_parent_id_notificaciones_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."notificaciones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_notificaciones_v" ADD CONSTRAINT "_notificaciones_v_version_recipient_id_users_id_fk" FOREIGN KEY ("version_recipient_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_notificaciones_v_rels" ADD CONSTRAINT "_notificaciones_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_notificaciones_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_notificaciones_v_rels" ADD CONSTRAINT "_notificaciones_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_notificaciones_v_rels" ADD CONSTRAINT "_notificaciones_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."automatizaciones_rels" ADD CONSTRAINT "automatizaciones_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."automatizaciones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."automatizaciones_rels" ADD CONSTRAINT "automatizaciones_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."automatizaciones_rels" ADD CONSTRAINT "automatizaciones_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_automatizaciones_v" ADD CONSTRAINT "_automatizaciones_v_parent_id_automatizaciones_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."automatizaciones"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_automatizaciones_v_rels" ADD CONSTRAINT "_automatizaciones_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_automatizaciones_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_automatizaciones_v_rels" ADD CONSTRAINT "_automatizaciones_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_automatizaciones_v_rels" ADD CONSTRAINT "_automatizaciones_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."auditoria" ADD CONSTRAINT "auditoria_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."auditoria_rels" ADD CONSTRAINT "auditoria_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."auditoria"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."auditoria_rels" ADD CONSTRAINT "auditoria_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."auditoria_rels" ADD CONSTRAINT "auditoria_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_auditoria_v" ADD CONSTRAINT "_auditoria_v_parent_id_auditoria_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."auditoria"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_auditoria_v" ADD CONSTRAINT "_auditoria_v_version_actor_id_users_id_fk" FOREIGN KEY ("version_actor_id") REFERENCES "asiste_qr"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_auditoria_v_rels" ADD CONSTRAINT "_auditoria_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_auditoria_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_auditoria_v_rels" ADD CONSTRAINT "_auditoria_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_auditoria_v_rels" ADD CONSTRAINT "_auditoria_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."media" ADD CONSTRAINT "media__h_folders_id_folders_id_fk" FOREIGN KEY ("_h_folders_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."media_rels" ADD CONSTRAINT "media_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."media_rels" ADD CONSTRAINT "media_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."media_rels" ADD CONSTRAINT "media_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."media_rels" ADD CONSTRAINT "media_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v" ADD CONSTRAINT "_media_v_parent_id_media_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v" ADD CONSTRAINT "_media_v_version__h_folders_id_folders_id_fk" FOREIGN KEY ("version__h_folders_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v_rels" ADD CONSTRAINT "_media_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_media_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v_rels" ADD CONSTRAINT "_media_v_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v_rels" ADD CONSTRAINT "_media_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_media_v_rels" ADD CONSTRAINT "_media_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."folders" ADD CONSTRAINT "folders__h_folders_id_folders_id_fk" FOREIGN KEY ("_h_folders_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."folders_rels" ADD CONSTRAINT "folders_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."folders_rels" ADD CONSTRAINT "folders_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."folders_rels" ADD CONSTRAINT "folders_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_folders_v" ADD CONSTRAINT "_folders_v_parent_id_folders_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_folders_v" ADD CONSTRAINT "_folders_v_version__h_folders_id_folders_id_fk" FOREIGN KEY ("version__h_folders_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_folders_v_rels" ADD CONSTRAINT "_folders_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_folders_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_folders_v_rels" ADD CONSTRAINT "_folders_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_folders_v_rels" ADD CONSTRAINT "_folders_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."tags" ADD CONSTRAINT "tags__h_tags_id_tags_id_fk" FOREIGN KEY ("_h_tags_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."tags_rels" ADD CONSTRAINT "tags_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."tags_rels" ADD CONSTRAINT "tags_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."tags_rels" ADD CONSTRAINT "tags_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_tags_v" ADD CONSTRAINT "_tags_v_parent_id_tags_id_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_tags_v" ADD CONSTRAINT "_tags_v_version__h_tags_id_tags_id_fk" FOREIGN KEY ("version__h_tags_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_tags_v_rels" ADD CONSTRAINT "_tags_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_tags_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_tags_v_rels" ADD CONSTRAINT "_tags_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_tags_v_rels" ADD CONSTRAINT "_tags_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_jobs_log" ADD CONSTRAINT "payload_jobs_log_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "asiste_qr"."payload_jobs"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."payload_locked_documents"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_estudiantes_fk" FOREIGN KEY ("estudiantes_id") REFERENCES "asiste_qr"."estudiantes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_docentes_fk" FOREIGN KEY ("docentes_id") REFERENCES "asiste_qr"."docentes"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cursos_fk" FOREIGN KEY ("cursos_id") REFERENCES "asiste_qr"."cursos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_matriculas_fk" FOREIGN KEY ("matriculas_id") REFERENCES "asiste_qr"."matriculas"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_horarios_fk" FOREIGN KEY ("horarios_id") REFERENCES "asiste_qr"."horarios"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_calendario_academico_fk" FOREIGN KEY ("calendario_academico_id") REFERENCES "asiste_qr"."calendario_academico"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_sesiones_fk" FOREIGN KEY ("sesiones_id") REFERENCES "asiste_qr"."sesiones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_codigos_qr_fk" FOREIGN KEY ("codigos_qr_id") REFERENCES "asiste_qr"."codigos_qr"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_asistencias_fk" FOREIGN KEY ("asistencias_id") REFERENCES "asiste_qr"."asistencias"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_eventos_fk" FOREIGN KEY ("eventos_id") REFERENCES "asiste_qr"."eventos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_inscripciones_eventos_fk" FOREIGN KEY ("inscripciones_eventos_id") REFERENCES "asiste_qr"."inscripciones_eventos"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_notificaciones_fk" FOREIGN KEY ("notificaciones_id") REFERENCES "asiste_qr"."notificaciones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_automatizaciones_fk" FOREIGN KEY ("automatizaciones_id") REFERENCES "asiste_qr"."automatizaciones"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_auditoria_fk" FOREIGN KEY ("auditoria_id") REFERENCES "asiste_qr"."auditoria"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_media_fk" FOREIGN KEY ("media_id") REFERENCES "asiste_qr"."media"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_folders_fk" FOREIGN KEY ("folders_id") REFERENCES "asiste_qr"."folders"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_tags_fk" FOREIGN KEY ("tags_id") REFERENCES "asiste_qr"."tags"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."payload_preferences"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_preferences_rels" ADD CONSTRAINT "payload_preferences_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_llm_instructions_rels" ADD CONSTRAINT "payload_llm_instructions_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."payload_llm_instructions"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_llm_instructions_rels" ADD CONSTRAINT "payload_llm_instructions_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."payload_llm_instructions_rels" ADD CONSTRAINT "payload_llm_instructions_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."attendance_settings_rels" ADD CONSTRAINT "attendance_settings_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."attendance_settings"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."attendance_settings_rels" ADD CONSTRAINT "attendance_settings_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."attendance_settings_rels" ADD CONSTRAINT "attendance_settings_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_attendance_settings_v_rels" ADD CONSTRAINT "_attendance_settings_v_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "asiste_qr"."_attendance_settings_v"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_attendance_settings_v_rels" ADD CONSTRAINT "_attendance_settings_v_rels_admins_fk" FOREIGN KEY ("admins_id") REFERENCES "asiste_qr"."admins"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "asiste_qr"."_attendance_settings_v_rels" ADD CONSTRAINT "_attendance_settings_v_rels_users_fk" FOREIGN KEY ("users_id") REFERENCES "asiste_qr"."users"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "admins_sessions_order_idx" ON "asiste_qr"."admins_sessions" USING btree ("_order");
  CREATE INDEX "admins_sessions_parent_id_idx" ON "asiste_qr"."admins_sessions" USING btree ("_parent_id");
  CREATE INDEX "admins_updated_at_idx" ON "asiste_qr"."admins" USING btree ("updated_at");
  CREATE INDEX "admins_created_at_idx" ON "asiste_qr"."admins" USING btree ("created_at");
  CREATE UNIQUE INDEX "admins_email_idx" ON "asiste_qr"."admins" USING btree ("email");
  CREATE INDEX "admins_rels_order_idx" ON "asiste_qr"."admins_rels" USING btree ("order");
  CREATE INDEX "admins_rels_parent_idx" ON "asiste_qr"."admins_rels" USING btree ("parent_id");
  CREATE INDEX "admins_rels_path_idx" ON "asiste_qr"."admins_rels" USING btree ("path");
  CREATE INDEX "admins_rels_admins_id_idx" ON "asiste_qr"."admins_rels" USING btree ("admins_id");
  CREATE INDEX "admins_rels_users_id_idx" ON "asiste_qr"."admins_rels" USING btree ("users_id");
  CREATE INDEX "users_updated_at_idx" ON "asiste_qr"."users" USING btree ("updated_at");
  CREATE INDEX "users_created_at_idx" ON "asiste_qr"."users" USING btree ("created_at");
  CREATE UNIQUE INDEX "users_email_idx" ON "asiste_qr"."users" USING btree ("email");
  CREATE INDEX "users_rels_order_idx" ON "asiste_qr"."users_rels" USING btree ("order");
  CREATE INDEX "users_rels_parent_idx" ON "asiste_qr"."users_rels" USING btree ("parent_id");
  CREATE INDEX "users_rels_path_idx" ON "asiste_qr"."users_rels" USING btree ("path");
  CREATE INDEX "users_rels_admins_id_idx" ON "asiste_qr"."users_rels" USING btree ("admins_id");
  CREATE INDEX "users_rels_users_id_idx" ON "asiste_qr"."users_rels" USING btree ("users_id");
  CREATE INDEX "_users_v_parent_idx" ON "asiste_qr"."_users_v" USING btree ("parent_id");
  CREATE INDEX "_users_v_version_version_updated_at_idx" ON "asiste_qr"."_users_v" USING btree ("version_updated_at");
  CREATE INDEX "_users_v_version_version_created_at_idx" ON "asiste_qr"."_users_v" USING btree ("version_created_at");
  CREATE INDEX "_users_v_version_version_email_idx" ON "asiste_qr"."_users_v" USING btree ("version_email");
  CREATE INDEX "_users_v_created_at_idx" ON "asiste_qr"."_users_v" USING btree ("created_at");
  CREATE INDEX "_users_v_updated_at_idx" ON "asiste_qr"."_users_v" USING btree ("updated_at");
  CREATE INDEX "_users_v_rels_order_idx" ON "asiste_qr"."_users_v_rels" USING btree ("order");
  CREATE INDEX "_users_v_rels_parent_idx" ON "asiste_qr"."_users_v_rels" USING btree ("parent_id");
  CREATE INDEX "_users_v_rels_path_idx" ON "asiste_qr"."_users_v_rels" USING btree ("path");
  CREATE INDEX "_users_v_rels_admins_id_idx" ON "asiste_qr"."_users_v_rels" USING btree ("admins_id");
  CREATE INDEX "_users_v_rels_users_id_idx" ON "asiste_qr"."_users_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "estudiantes_user_idx" ON "asiste_qr"."estudiantes" USING btree ("user_id");
  CREATE UNIQUE INDEX "estudiantes_student_code_idx" ON "asiste_qr"."estudiantes" USING btree ("student_code");
  CREATE UNIQUE INDEX "estudiantes_dni_idx" ON "asiste_qr"."estudiantes" USING btree ("dni");
  CREATE INDEX "estudiantes_updated_at_idx" ON "asiste_qr"."estudiantes" USING btree ("updated_at");
  CREATE INDEX "estudiantes_created_at_idx" ON "asiste_qr"."estudiantes" USING btree ("created_at");
  CREATE INDEX "estudiantes_rels_order_idx" ON "asiste_qr"."estudiantes_rels" USING btree ("order");
  CREATE INDEX "estudiantes_rels_parent_idx" ON "asiste_qr"."estudiantes_rels" USING btree ("parent_id");
  CREATE INDEX "estudiantes_rels_path_idx" ON "asiste_qr"."estudiantes_rels" USING btree ("path");
  CREATE INDEX "estudiantes_rels_admins_id_idx" ON "asiste_qr"."estudiantes_rels" USING btree ("admins_id");
  CREATE INDEX "estudiantes_rels_users_id_idx" ON "asiste_qr"."estudiantes_rels" USING btree ("users_id");
  CREATE INDEX "_estudiantes_v_parent_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("parent_id");
  CREATE INDEX "_estudiantes_v_version_version_user_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("version_user_id");
  CREATE INDEX "_estudiantes_v_version_version_student_code_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("version_student_code");
  CREATE INDEX "_estudiantes_v_version_version_dni_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("version_dni");
  CREATE INDEX "_estudiantes_v_version_version_updated_at_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("version_updated_at");
  CREATE INDEX "_estudiantes_v_version_version_created_at_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("version_created_at");
  CREATE INDEX "_estudiantes_v_created_at_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("created_at");
  CREATE INDEX "_estudiantes_v_updated_at_idx" ON "asiste_qr"."_estudiantes_v" USING btree ("updated_at");
  CREATE INDEX "_estudiantes_v_rels_order_idx" ON "asiste_qr"."_estudiantes_v_rels" USING btree ("order");
  CREATE INDEX "_estudiantes_v_rels_parent_idx" ON "asiste_qr"."_estudiantes_v_rels" USING btree ("parent_id");
  CREATE INDEX "_estudiantes_v_rels_path_idx" ON "asiste_qr"."_estudiantes_v_rels" USING btree ("path");
  CREATE INDEX "_estudiantes_v_rels_admins_id_idx" ON "asiste_qr"."_estudiantes_v_rels" USING btree ("admins_id");
  CREATE INDEX "_estudiantes_v_rels_users_id_idx" ON "asiste_qr"."_estudiantes_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "docentes_user_idx" ON "asiste_qr"."docentes" USING btree ("user_id");
  CREATE UNIQUE INDEX "docentes_teacher_code_idx" ON "asiste_qr"."docentes" USING btree ("teacher_code");
  CREATE UNIQUE INDEX "docentes_dni_idx" ON "asiste_qr"."docentes" USING btree ("dni");
  CREATE INDEX "docentes_updated_at_idx" ON "asiste_qr"."docentes" USING btree ("updated_at");
  CREATE INDEX "docentes_created_at_idx" ON "asiste_qr"."docentes" USING btree ("created_at");
  CREATE INDEX "docentes_rels_order_idx" ON "asiste_qr"."docentes_rels" USING btree ("order");
  CREATE INDEX "docentes_rels_parent_idx" ON "asiste_qr"."docentes_rels" USING btree ("parent_id");
  CREATE INDEX "docentes_rels_path_idx" ON "asiste_qr"."docentes_rels" USING btree ("path");
  CREATE INDEX "docentes_rels_admins_id_idx" ON "asiste_qr"."docentes_rels" USING btree ("admins_id");
  CREATE INDEX "docentes_rels_users_id_idx" ON "asiste_qr"."docentes_rels" USING btree ("users_id");
  CREATE INDEX "_docentes_v_parent_idx" ON "asiste_qr"."_docentes_v" USING btree ("parent_id");
  CREATE INDEX "_docentes_v_version_version_user_idx" ON "asiste_qr"."_docentes_v" USING btree ("version_user_id");
  CREATE INDEX "_docentes_v_version_version_teacher_code_idx" ON "asiste_qr"."_docentes_v" USING btree ("version_teacher_code");
  CREATE INDEX "_docentes_v_version_version_dni_idx" ON "asiste_qr"."_docentes_v" USING btree ("version_dni");
  CREATE INDEX "_docentes_v_version_version_updated_at_idx" ON "asiste_qr"."_docentes_v" USING btree ("version_updated_at");
  CREATE INDEX "_docentes_v_version_version_created_at_idx" ON "asiste_qr"."_docentes_v" USING btree ("version_created_at");
  CREATE INDEX "_docentes_v_created_at_idx" ON "asiste_qr"."_docentes_v" USING btree ("created_at");
  CREATE INDEX "_docentes_v_updated_at_idx" ON "asiste_qr"."_docentes_v" USING btree ("updated_at");
  CREATE INDEX "_docentes_v_rels_order_idx" ON "asiste_qr"."_docentes_v_rels" USING btree ("order");
  CREATE INDEX "_docentes_v_rels_parent_idx" ON "asiste_qr"."_docentes_v_rels" USING btree ("parent_id");
  CREATE INDEX "_docentes_v_rels_path_idx" ON "asiste_qr"."_docentes_v_rels" USING btree ("path");
  CREATE INDEX "_docentes_v_rels_admins_id_idx" ON "asiste_qr"."_docentes_v_rels" USING btree ("admins_id");
  CREATE INDEX "_docentes_v_rels_users_id_idx" ON "asiste_qr"."_docentes_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "cursos_code_idx" ON "asiste_qr"."cursos" USING btree ("code");
  CREATE INDEX "cursos_teacher_idx" ON "asiste_qr"."cursos" USING btree ("teacher_id");
  CREATE INDEX "cursos_updated_at_idx" ON "asiste_qr"."cursos" USING btree ("updated_at");
  CREATE INDEX "cursos_created_at_idx" ON "asiste_qr"."cursos" USING btree ("created_at");
  CREATE INDEX "cursos_rels_order_idx" ON "asiste_qr"."cursos_rels" USING btree ("order");
  CREATE INDEX "cursos_rels_parent_idx" ON "asiste_qr"."cursos_rels" USING btree ("parent_id");
  CREATE INDEX "cursos_rels_path_idx" ON "asiste_qr"."cursos_rels" USING btree ("path");
  CREATE INDEX "cursos_rels_admins_id_idx" ON "asiste_qr"."cursos_rels" USING btree ("admins_id");
  CREATE INDEX "cursos_rels_users_id_idx" ON "asiste_qr"."cursos_rels" USING btree ("users_id");
  CREATE INDEX "_cursos_v_parent_idx" ON "asiste_qr"."_cursos_v" USING btree ("parent_id");
  CREATE INDEX "_cursos_v_version_version_code_idx" ON "asiste_qr"."_cursos_v" USING btree ("version_code");
  CREATE INDEX "_cursos_v_version_version_teacher_idx" ON "asiste_qr"."_cursos_v" USING btree ("version_teacher_id");
  CREATE INDEX "_cursos_v_version_version_updated_at_idx" ON "asiste_qr"."_cursos_v" USING btree ("version_updated_at");
  CREATE INDEX "_cursos_v_version_version_created_at_idx" ON "asiste_qr"."_cursos_v" USING btree ("version_created_at");
  CREATE INDEX "_cursos_v_created_at_idx" ON "asiste_qr"."_cursos_v" USING btree ("created_at");
  CREATE INDEX "_cursos_v_updated_at_idx" ON "asiste_qr"."_cursos_v" USING btree ("updated_at");
  CREATE INDEX "_cursos_v_rels_order_idx" ON "asiste_qr"."_cursos_v_rels" USING btree ("order");
  CREATE INDEX "_cursos_v_rels_parent_idx" ON "asiste_qr"."_cursos_v_rels" USING btree ("parent_id");
  CREATE INDEX "_cursos_v_rels_path_idx" ON "asiste_qr"."_cursos_v_rels" USING btree ("path");
  CREATE INDEX "_cursos_v_rels_admins_id_idx" ON "asiste_qr"."_cursos_v_rels" USING btree ("admins_id");
  CREATE INDEX "_cursos_v_rels_users_id_idx" ON "asiste_qr"."_cursos_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "matriculas_key_idx" ON "asiste_qr"."matriculas" USING btree ("key");
  CREATE INDEX "matriculas_student_idx" ON "asiste_qr"."matriculas" USING btree ("student_id");
  CREATE INDEX "matriculas_course_idx" ON "asiste_qr"."matriculas" USING btree ("course_id");
  CREATE INDEX "matriculas_updated_at_idx" ON "asiste_qr"."matriculas" USING btree ("updated_at");
  CREATE INDEX "matriculas_created_at_idx" ON "asiste_qr"."matriculas" USING btree ("created_at");
  CREATE INDEX "matriculas_rels_order_idx" ON "asiste_qr"."matriculas_rels" USING btree ("order");
  CREATE INDEX "matriculas_rels_parent_idx" ON "asiste_qr"."matriculas_rels" USING btree ("parent_id");
  CREATE INDEX "matriculas_rels_path_idx" ON "asiste_qr"."matriculas_rels" USING btree ("path");
  CREATE INDEX "matriculas_rels_admins_id_idx" ON "asiste_qr"."matriculas_rels" USING btree ("admins_id");
  CREATE INDEX "matriculas_rels_users_id_idx" ON "asiste_qr"."matriculas_rels" USING btree ("users_id");
  CREATE INDEX "_matriculas_v_parent_idx" ON "asiste_qr"."_matriculas_v" USING btree ("parent_id");
  CREATE INDEX "_matriculas_v_version_version_key_idx" ON "asiste_qr"."_matriculas_v" USING btree ("version_key");
  CREATE INDEX "_matriculas_v_version_version_student_idx" ON "asiste_qr"."_matriculas_v" USING btree ("version_student_id");
  CREATE INDEX "_matriculas_v_version_version_course_idx" ON "asiste_qr"."_matriculas_v" USING btree ("version_course_id");
  CREATE INDEX "_matriculas_v_version_version_updated_at_idx" ON "asiste_qr"."_matriculas_v" USING btree ("version_updated_at");
  CREATE INDEX "_matriculas_v_version_version_created_at_idx" ON "asiste_qr"."_matriculas_v" USING btree ("version_created_at");
  CREATE INDEX "_matriculas_v_created_at_idx" ON "asiste_qr"."_matriculas_v" USING btree ("created_at");
  CREATE INDEX "_matriculas_v_updated_at_idx" ON "asiste_qr"."_matriculas_v" USING btree ("updated_at");
  CREATE INDEX "_matriculas_v_rels_order_idx" ON "asiste_qr"."_matriculas_v_rels" USING btree ("order");
  CREATE INDEX "_matriculas_v_rels_parent_idx" ON "asiste_qr"."_matriculas_v_rels" USING btree ("parent_id");
  CREATE INDEX "_matriculas_v_rels_path_idx" ON "asiste_qr"."_matriculas_v_rels" USING btree ("path");
  CREATE INDEX "_matriculas_v_rels_admins_id_idx" ON "asiste_qr"."_matriculas_v_rels" USING btree ("admins_id");
  CREATE INDEX "_matriculas_v_rels_users_id_idx" ON "asiste_qr"."_matriculas_v_rels" USING btree ("users_id");
  CREATE INDEX "horarios_course_idx" ON "asiste_qr"."horarios" USING btree ("course_id");
  CREATE INDEX "horarios_teacher_idx" ON "asiste_qr"."horarios" USING btree ("teacher_id");
  CREATE INDEX "horarios_updated_at_idx" ON "asiste_qr"."horarios" USING btree ("updated_at");
  CREATE INDEX "horarios_created_at_idx" ON "asiste_qr"."horarios" USING btree ("created_at");
  CREATE INDEX "horarios_rels_order_idx" ON "asiste_qr"."horarios_rels" USING btree ("order");
  CREATE INDEX "horarios_rels_parent_idx" ON "asiste_qr"."horarios_rels" USING btree ("parent_id");
  CREATE INDEX "horarios_rels_path_idx" ON "asiste_qr"."horarios_rels" USING btree ("path");
  CREATE INDEX "horarios_rels_admins_id_idx" ON "asiste_qr"."horarios_rels" USING btree ("admins_id");
  CREATE INDEX "horarios_rels_users_id_idx" ON "asiste_qr"."horarios_rels" USING btree ("users_id");
  CREATE INDEX "_horarios_v_parent_idx" ON "asiste_qr"."_horarios_v" USING btree ("parent_id");
  CREATE INDEX "_horarios_v_version_version_course_idx" ON "asiste_qr"."_horarios_v" USING btree ("version_course_id");
  CREATE INDEX "_horarios_v_version_version_teacher_idx" ON "asiste_qr"."_horarios_v" USING btree ("version_teacher_id");
  CREATE INDEX "_horarios_v_version_version_updated_at_idx" ON "asiste_qr"."_horarios_v" USING btree ("version_updated_at");
  CREATE INDEX "_horarios_v_version_version_created_at_idx" ON "asiste_qr"."_horarios_v" USING btree ("version_created_at");
  CREATE INDEX "_horarios_v_created_at_idx" ON "asiste_qr"."_horarios_v" USING btree ("created_at");
  CREATE INDEX "_horarios_v_updated_at_idx" ON "asiste_qr"."_horarios_v" USING btree ("updated_at");
  CREATE INDEX "_horarios_v_rels_order_idx" ON "asiste_qr"."_horarios_v_rels" USING btree ("order");
  CREATE INDEX "_horarios_v_rels_parent_idx" ON "asiste_qr"."_horarios_v_rels" USING btree ("parent_id");
  CREATE INDEX "_horarios_v_rels_path_idx" ON "asiste_qr"."_horarios_v_rels" USING btree ("path");
  CREATE INDEX "_horarios_v_rels_admins_id_idx" ON "asiste_qr"."_horarios_v_rels" USING btree ("admins_id");
  CREATE INDEX "_horarios_v_rels_users_id_idx" ON "asiste_qr"."_horarios_v_rels" USING btree ("users_id");
  CREATE INDEX "calendario_academico_date_idx" ON "asiste_qr"."calendario_academico" USING btree ("date");
  CREATE INDEX "calendario_academico_course_idx" ON "asiste_qr"."calendario_academico" USING btree ("course_id");
  CREATE INDEX "calendario_academico_schedule_idx" ON "asiste_qr"."calendario_academico" USING btree ("schedule_id");
  CREATE INDEX "calendario_academico_updated_at_idx" ON "asiste_qr"."calendario_academico" USING btree ("updated_at");
  CREATE INDEX "calendario_academico_created_at_idx" ON "asiste_qr"."calendario_academico" USING btree ("created_at");
  CREATE INDEX "calendario_academico_rels_order_idx" ON "asiste_qr"."calendario_academico_rels" USING btree ("order");
  CREATE INDEX "calendario_academico_rels_parent_idx" ON "asiste_qr"."calendario_academico_rels" USING btree ("parent_id");
  CREATE INDEX "calendario_academico_rels_path_idx" ON "asiste_qr"."calendario_academico_rels" USING btree ("path");
  CREATE INDEX "calendario_academico_rels_admins_id_idx" ON "asiste_qr"."calendario_academico_rels" USING btree ("admins_id");
  CREATE INDEX "calendario_academico_rels_users_id_idx" ON "asiste_qr"."calendario_academico_rels" USING btree ("users_id");
  CREATE INDEX "_calendario_academico_v_parent_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("parent_id");
  CREATE INDEX "_calendario_academico_v_version_version_date_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("version_date");
  CREATE INDEX "_calendario_academico_v_version_version_course_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("version_course_id");
  CREATE INDEX "_calendario_academico_v_version_version_schedule_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("version_schedule_id");
  CREATE INDEX "_calendario_academico_v_version_version_updated_at_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("version_updated_at");
  CREATE INDEX "_calendario_academico_v_version_version_created_at_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("version_created_at");
  CREATE INDEX "_calendario_academico_v_created_at_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("created_at");
  CREATE INDEX "_calendario_academico_v_updated_at_idx" ON "asiste_qr"."_calendario_academico_v" USING btree ("updated_at");
  CREATE INDEX "_calendario_academico_v_rels_order_idx" ON "asiste_qr"."_calendario_academico_v_rels" USING btree ("order");
  CREATE INDEX "_calendario_academico_v_rels_parent_idx" ON "asiste_qr"."_calendario_academico_v_rels" USING btree ("parent_id");
  CREATE INDEX "_calendario_academico_v_rels_path_idx" ON "asiste_qr"."_calendario_academico_v_rels" USING btree ("path");
  CREATE INDEX "_calendario_academico_v_rels_admins_id_idx" ON "asiste_qr"."_calendario_academico_v_rels" USING btree ("admins_id");
  CREATE INDEX "_calendario_academico_v_rels_users_id_idx" ON "asiste_qr"."_calendario_academico_v_rels" USING btree ("users_id");
  CREATE INDEX "sesiones_course_idx" ON "asiste_qr"."sesiones" USING btree ("course_id");
  CREATE INDEX "sesiones_schedule_idx" ON "asiste_qr"."sesiones" USING btree ("schedule_id");
  CREATE INDEX "sesiones_teacher_idx" ON "asiste_qr"."sesiones" USING btree ("teacher_id");
  CREATE INDEX "sesiones_starts_at_idx" ON "asiste_qr"."sesiones" USING btree ("starts_at");
  CREATE INDEX "sesiones_ends_at_idx" ON "asiste_qr"."sesiones" USING btree ("ends_at");
  CREATE INDEX "sesiones_status_idx" ON "asiste_qr"."sesiones" USING btree ("status");
  CREATE UNIQUE INDEX "sesiones_automation_key_idx" ON "asiste_qr"."sesiones" USING btree ("automation_key");
  CREATE INDEX "sesiones_automation_status_idx" ON "asiste_qr"."sesiones" USING btree ("automation_status");
  CREATE INDEX "sesiones_present_until_idx" ON "asiste_qr"."sesiones" USING btree ("present_until");
  CREATE INDEX "sesiones_registration_closes_at_idx" ON "asiste_qr"."sesiones" USING btree ("registration_closes_at");
  CREATE INDEX "sesiones_updated_at_idx" ON "asiste_qr"."sesiones" USING btree ("updated_at");
  CREATE INDEX "sesiones_created_at_idx" ON "asiste_qr"."sesiones" USING btree ("created_at");
  CREATE INDEX "sesiones_rels_order_idx" ON "asiste_qr"."sesiones_rels" USING btree ("order");
  CREATE INDEX "sesiones_rels_parent_idx" ON "asiste_qr"."sesiones_rels" USING btree ("parent_id");
  CREATE INDEX "sesiones_rels_path_idx" ON "asiste_qr"."sesiones_rels" USING btree ("path");
  CREATE INDEX "sesiones_rels_admins_id_idx" ON "asiste_qr"."sesiones_rels" USING btree ("admins_id");
  CREATE INDEX "sesiones_rels_users_id_idx" ON "asiste_qr"."sesiones_rels" USING btree ("users_id");
  CREATE INDEX "_sesiones_v_parent_idx" ON "asiste_qr"."_sesiones_v" USING btree ("parent_id");
  CREATE INDEX "_sesiones_v_version_version_course_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_course_id");
  CREATE INDEX "_sesiones_v_version_version_schedule_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_schedule_id");
  CREATE INDEX "_sesiones_v_version_version_teacher_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_teacher_id");
  CREATE INDEX "_sesiones_v_version_version_starts_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_starts_at");
  CREATE INDEX "_sesiones_v_version_version_ends_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_ends_at");
  CREATE INDEX "_sesiones_v_version_version_status_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_status");
  CREATE INDEX "_sesiones_v_version_version_automation_key_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_automation_key");
  CREATE INDEX "_sesiones_v_version_version_automation_status_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_automation_status");
  CREATE INDEX "_sesiones_v_version_version_present_until_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_present_until");
  CREATE INDEX "_sesiones_v_version_version_registration_closes_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_registration_closes_at");
  CREATE INDEX "_sesiones_v_version_version_updated_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_updated_at");
  CREATE INDEX "_sesiones_v_version_version_created_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("version_created_at");
  CREATE INDEX "_sesiones_v_created_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("created_at");
  CREATE INDEX "_sesiones_v_updated_at_idx" ON "asiste_qr"."_sesiones_v" USING btree ("updated_at");
  CREATE INDEX "_sesiones_v_rels_order_idx" ON "asiste_qr"."_sesiones_v_rels" USING btree ("order");
  CREATE INDEX "_sesiones_v_rels_parent_idx" ON "asiste_qr"."_sesiones_v_rels" USING btree ("parent_id");
  CREATE INDEX "_sesiones_v_rels_path_idx" ON "asiste_qr"."_sesiones_v_rels" USING btree ("path");
  CREATE INDEX "_sesiones_v_rels_admins_id_idx" ON "asiste_qr"."_sesiones_v_rels" USING btree ("admins_id");
  CREATE INDEX "_sesiones_v_rels_users_id_idx" ON "asiste_qr"."_sesiones_v_rels" USING btree ("users_id");
  CREATE INDEX "codigos_qr_session_idx" ON "asiste_qr"."codigos_qr" USING btree ("session_id");
  CREATE UNIQUE INDEX "codigos_qr_token_idx" ON "asiste_qr"."codigos_qr" USING btree ("token");
  CREATE INDEX "codigos_qr_expires_at_idx" ON "asiste_qr"."codigos_qr" USING btree ("expires_at");
  CREATE INDEX "codigos_qr_active_idx" ON "asiste_qr"."codigos_qr" USING btree ("active");
  CREATE INDEX "codigos_qr_updated_at_idx" ON "asiste_qr"."codigos_qr" USING btree ("updated_at");
  CREATE INDEX "codigos_qr_created_at_idx" ON "asiste_qr"."codigos_qr" USING btree ("created_at");
  CREATE INDEX "codigos_qr_rels_order_idx" ON "asiste_qr"."codigos_qr_rels" USING btree ("order");
  CREATE INDEX "codigos_qr_rels_parent_idx" ON "asiste_qr"."codigos_qr_rels" USING btree ("parent_id");
  CREATE INDEX "codigos_qr_rels_path_idx" ON "asiste_qr"."codigos_qr_rels" USING btree ("path");
  CREATE INDEX "codigos_qr_rels_admins_id_idx" ON "asiste_qr"."codigos_qr_rels" USING btree ("admins_id");
  CREATE INDEX "codigos_qr_rels_users_id_idx" ON "asiste_qr"."codigos_qr_rels" USING btree ("users_id");
  CREATE INDEX "_codigos_qr_v_parent_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("parent_id");
  CREATE INDEX "_codigos_qr_v_version_version_session_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_session_id");
  CREATE INDEX "_codigos_qr_v_version_version_token_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_token");
  CREATE INDEX "_codigos_qr_v_version_version_expires_at_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_expires_at");
  CREATE INDEX "_codigos_qr_v_version_version_active_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_active");
  CREATE INDEX "_codigos_qr_v_version_version_updated_at_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_updated_at");
  CREATE INDEX "_codigos_qr_v_version_version_created_at_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("version_created_at");
  CREATE INDEX "_codigos_qr_v_created_at_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("created_at");
  CREATE INDEX "_codigos_qr_v_updated_at_idx" ON "asiste_qr"."_codigos_qr_v" USING btree ("updated_at");
  CREATE INDEX "_codigos_qr_v_rels_order_idx" ON "asiste_qr"."_codigos_qr_v_rels" USING btree ("order");
  CREATE INDEX "_codigos_qr_v_rels_parent_idx" ON "asiste_qr"."_codigos_qr_v_rels" USING btree ("parent_id");
  CREATE INDEX "_codigos_qr_v_rels_path_idx" ON "asiste_qr"."_codigos_qr_v_rels" USING btree ("path");
  CREATE INDEX "_codigos_qr_v_rels_admins_id_idx" ON "asiste_qr"."_codigos_qr_v_rels" USING btree ("admins_id");
  CREATE INDEX "_codigos_qr_v_rels_users_id_idx" ON "asiste_qr"."_codigos_qr_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "asistencias_key_idx" ON "asiste_qr"."asistencias" USING btree ("key");
  CREATE INDEX "asistencias_student_idx" ON "asiste_qr"."asistencias" USING btree ("student_id");
  CREATE INDEX "asistencias_session_idx" ON "asiste_qr"."asistencias" USING btree ("session_id");
  CREATE INDEX "asistencias_registered_at_idx" ON "asiste_qr"."asistencias" USING btree ("registered_at");
  CREATE INDEX "asistencias_attendance_status_idx" ON "asiste_qr"."asistencias" USING btree ("attendance_status");
  CREATE UNIQUE INDEX "asistencias_validation_id_idx" ON "asiste_qr"."asistencias" USING btree ("validation_id");
  CREATE INDEX "asistencias_updated_at_idx" ON "asiste_qr"."asistencias" USING btree ("updated_at");
  CREATE INDEX "asistencias_created_at_idx" ON "asiste_qr"."asistencias" USING btree ("created_at");
  CREATE INDEX "asistencias_rels_order_idx" ON "asiste_qr"."asistencias_rels" USING btree ("order");
  CREATE INDEX "asistencias_rels_parent_idx" ON "asiste_qr"."asistencias_rels" USING btree ("parent_id");
  CREATE INDEX "asistencias_rels_path_idx" ON "asiste_qr"."asistencias_rels" USING btree ("path");
  CREATE INDEX "asistencias_rels_admins_id_idx" ON "asiste_qr"."asistencias_rels" USING btree ("admins_id");
  CREATE INDEX "asistencias_rels_users_id_idx" ON "asiste_qr"."asistencias_rels" USING btree ("users_id");
  CREATE INDEX "_asistencias_v_parent_idx" ON "asiste_qr"."_asistencias_v" USING btree ("parent_id");
  CREATE INDEX "_asistencias_v_version_version_key_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_key");
  CREATE INDEX "_asistencias_v_version_version_student_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_student_id");
  CREATE INDEX "_asistencias_v_version_version_session_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_session_id");
  CREATE INDEX "_asistencias_v_version_version_registered_at_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_registered_at");
  CREATE INDEX "_asistencias_v_version_version_attendance_status_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_attendance_status");
  CREATE INDEX "_asistencias_v_version_version_validation_id_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_validation_id");
  CREATE INDEX "_asistencias_v_version_version_updated_at_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_updated_at");
  CREATE INDEX "_asistencias_v_version_version_created_at_idx" ON "asiste_qr"."_asistencias_v" USING btree ("version_created_at");
  CREATE INDEX "_asistencias_v_created_at_idx" ON "asiste_qr"."_asistencias_v" USING btree ("created_at");
  CREATE INDEX "_asistencias_v_updated_at_idx" ON "asiste_qr"."_asistencias_v" USING btree ("updated_at");
  CREATE INDEX "_asistencias_v_rels_order_idx" ON "asiste_qr"."_asistencias_v_rels" USING btree ("order");
  CREATE INDEX "_asistencias_v_rels_parent_idx" ON "asiste_qr"."_asistencias_v_rels" USING btree ("parent_id");
  CREATE INDEX "_asistencias_v_rels_path_idx" ON "asiste_qr"."_asistencias_v_rels" USING btree ("path");
  CREATE INDEX "_asistencias_v_rels_admins_id_idx" ON "asiste_qr"."_asistencias_v_rels" USING btree ("admins_id");
  CREATE INDEX "_asistencias_v_rels_users_id_idx" ON "asiste_qr"."_asistencias_v_rels" USING btree ("users_id");
  CREATE INDEX "eventos_updated_at_idx" ON "asiste_qr"."eventos" USING btree ("updated_at");
  CREATE INDEX "eventos_created_at_idx" ON "asiste_qr"."eventos" USING btree ("created_at");
  CREATE INDEX "eventos_rels_order_idx" ON "asiste_qr"."eventos_rels" USING btree ("order");
  CREATE INDEX "eventos_rels_parent_idx" ON "asiste_qr"."eventos_rels" USING btree ("parent_id");
  CREATE INDEX "eventos_rels_path_idx" ON "asiste_qr"."eventos_rels" USING btree ("path");
  CREATE INDEX "eventos_rels_admins_id_idx" ON "asiste_qr"."eventos_rels" USING btree ("admins_id");
  CREATE INDEX "eventos_rels_users_id_idx" ON "asiste_qr"."eventos_rels" USING btree ("users_id");
  CREATE INDEX "_eventos_v_parent_idx" ON "asiste_qr"."_eventos_v" USING btree ("parent_id");
  CREATE INDEX "_eventos_v_version_version_updated_at_idx" ON "asiste_qr"."_eventos_v" USING btree ("version_updated_at");
  CREATE INDEX "_eventos_v_version_version_created_at_idx" ON "asiste_qr"."_eventos_v" USING btree ("version_created_at");
  CREATE INDEX "_eventos_v_created_at_idx" ON "asiste_qr"."_eventos_v" USING btree ("created_at");
  CREATE INDEX "_eventos_v_updated_at_idx" ON "asiste_qr"."_eventos_v" USING btree ("updated_at");
  CREATE INDEX "_eventos_v_rels_order_idx" ON "asiste_qr"."_eventos_v_rels" USING btree ("order");
  CREATE INDEX "_eventos_v_rels_parent_idx" ON "asiste_qr"."_eventos_v_rels" USING btree ("parent_id");
  CREATE INDEX "_eventos_v_rels_path_idx" ON "asiste_qr"."_eventos_v_rels" USING btree ("path");
  CREATE INDEX "_eventos_v_rels_admins_id_idx" ON "asiste_qr"."_eventos_v_rels" USING btree ("admins_id");
  CREATE INDEX "_eventos_v_rels_users_id_idx" ON "asiste_qr"."_eventos_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "inscripciones_eventos_key_idx" ON "asiste_qr"."inscripciones_eventos" USING btree ("key");
  CREATE INDEX "inscripciones_eventos_event_idx" ON "asiste_qr"."inscripciones_eventos" USING btree ("event_id");
  CREATE INDEX "inscripciones_eventos_participant_idx" ON "asiste_qr"."inscripciones_eventos" USING btree ("participant_id");
  CREATE INDEX "inscripciones_eventos_updated_at_idx" ON "asiste_qr"."inscripciones_eventos" USING btree ("updated_at");
  CREATE INDEX "inscripciones_eventos_created_at_idx" ON "asiste_qr"."inscripciones_eventos" USING btree ("created_at");
  CREATE INDEX "inscripciones_eventos_rels_order_idx" ON "asiste_qr"."inscripciones_eventos_rels" USING btree ("order");
  CREATE INDEX "inscripciones_eventos_rels_parent_idx" ON "asiste_qr"."inscripciones_eventos_rels" USING btree ("parent_id");
  CREATE INDEX "inscripciones_eventos_rels_path_idx" ON "asiste_qr"."inscripciones_eventos_rels" USING btree ("path");
  CREATE INDEX "inscripciones_eventos_rels_admins_id_idx" ON "asiste_qr"."inscripciones_eventos_rels" USING btree ("admins_id");
  CREATE INDEX "inscripciones_eventos_rels_users_id_idx" ON "asiste_qr"."inscripciones_eventos_rels" USING btree ("users_id");
  CREATE INDEX "_inscripciones_eventos_v_parent_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("parent_id");
  CREATE INDEX "_inscripciones_eventos_v_version_version_key_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("version_key");
  CREATE INDEX "_inscripciones_eventos_v_version_version_event_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("version_event_id");
  CREATE INDEX "_inscripciones_eventos_v_version_version_participant_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("version_participant_id");
  CREATE INDEX "_inscripciones_eventos_v_version_version_updated_at_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("version_updated_at");
  CREATE INDEX "_inscripciones_eventos_v_version_version_created_at_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("version_created_at");
  CREATE INDEX "_inscripciones_eventos_v_created_at_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("created_at");
  CREATE INDEX "_inscripciones_eventos_v_updated_at_idx" ON "asiste_qr"."_inscripciones_eventos_v" USING btree ("updated_at");
  CREATE INDEX "_inscripciones_eventos_v_rels_order_idx" ON "asiste_qr"."_inscripciones_eventos_v_rels" USING btree ("order");
  CREATE INDEX "_inscripciones_eventos_v_rels_parent_idx" ON "asiste_qr"."_inscripciones_eventos_v_rels" USING btree ("parent_id");
  CREATE INDEX "_inscripciones_eventos_v_rels_path_idx" ON "asiste_qr"."_inscripciones_eventos_v_rels" USING btree ("path");
  CREATE INDEX "_inscripciones_eventos_v_rels_admins_id_idx" ON "asiste_qr"."_inscripciones_eventos_v_rels" USING btree ("admins_id");
  CREATE INDEX "_inscripciones_eventos_v_rels_users_id_idx" ON "asiste_qr"."_inscripciones_eventos_v_rels" USING btree ("users_id");
  CREATE INDEX "notificaciones_recipient_idx" ON "asiste_qr"."notificaciones" USING btree ("recipient_id");
  CREATE INDEX "notificaciones_read_idx" ON "asiste_qr"."notificaciones" USING btree ("read");
  CREATE INDEX "notificaciones_updated_at_idx" ON "asiste_qr"."notificaciones" USING btree ("updated_at");
  CREATE INDEX "notificaciones_created_at_idx" ON "asiste_qr"."notificaciones" USING btree ("created_at");
  CREATE INDEX "notificaciones_rels_order_idx" ON "asiste_qr"."notificaciones_rels" USING btree ("order");
  CREATE INDEX "notificaciones_rels_parent_idx" ON "asiste_qr"."notificaciones_rels" USING btree ("parent_id");
  CREATE INDEX "notificaciones_rels_path_idx" ON "asiste_qr"."notificaciones_rels" USING btree ("path");
  CREATE INDEX "notificaciones_rels_admins_id_idx" ON "asiste_qr"."notificaciones_rels" USING btree ("admins_id");
  CREATE INDEX "notificaciones_rels_users_id_idx" ON "asiste_qr"."notificaciones_rels" USING btree ("users_id");
  CREATE INDEX "_notificaciones_v_parent_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("parent_id");
  CREATE INDEX "_notificaciones_v_version_version_recipient_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("version_recipient_id");
  CREATE INDEX "_notificaciones_v_version_version_read_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("version_read");
  CREATE INDEX "_notificaciones_v_version_version_updated_at_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("version_updated_at");
  CREATE INDEX "_notificaciones_v_version_version_created_at_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("version_created_at");
  CREATE INDEX "_notificaciones_v_created_at_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("created_at");
  CREATE INDEX "_notificaciones_v_updated_at_idx" ON "asiste_qr"."_notificaciones_v" USING btree ("updated_at");
  CREATE INDEX "_notificaciones_v_rels_order_idx" ON "asiste_qr"."_notificaciones_v_rels" USING btree ("order");
  CREATE INDEX "_notificaciones_v_rels_parent_idx" ON "asiste_qr"."_notificaciones_v_rels" USING btree ("parent_id");
  CREATE INDEX "_notificaciones_v_rels_path_idx" ON "asiste_qr"."_notificaciones_v_rels" USING btree ("path");
  CREATE INDEX "_notificaciones_v_rels_admins_id_idx" ON "asiste_qr"."_notificaciones_v_rels" USING btree ("admins_id");
  CREATE INDEX "_notificaciones_v_rels_users_id_idx" ON "asiste_qr"."_notificaciones_v_rels" USING btree ("users_id");
  CREATE INDEX "automatizaciones_updated_at_idx" ON "asiste_qr"."automatizaciones" USING btree ("updated_at");
  CREATE INDEX "automatizaciones_created_at_idx" ON "asiste_qr"."automatizaciones" USING btree ("created_at");
  CREATE INDEX "automatizaciones_rels_order_idx" ON "asiste_qr"."automatizaciones_rels" USING btree ("order");
  CREATE INDEX "automatizaciones_rels_parent_idx" ON "asiste_qr"."automatizaciones_rels" USING btree ("parent_id");
  CREATE INDEX "automatizaciones_rels_path_idx" ON "asiste_qr"."automatizaciones_rels" USING btree ("path");
  CREATE INDEX "automatizaciones_rels_admins_id_idx" ON "asiste_qr"."automatizaciones_rels" USING btree ("admins_id");
  CREATE INDEX "automatizaciones_rels_users_id_idx" ON "asiste_qr"."automatizaciones_rels" USING btree ("users_id");
  CREATE INDEX "_automatizaciones_v_parent_idx" ON "asiste_qr"."_automatizaciones_v" USING btree ("parent_id");
  CREATE INDEX "_automatizaciones_v_version_version_updated_at_idx" ON "asiste_qr"."_automatizaciones_v" USING btree ("version_updated_at");
  CREATE INDEX "_automatizaciones_v_version_version_created_at_idx" ON "asiste_qr"."_automatizaciones_v" USING btree ("version_created_at");
  CREATE INDEX "_automatizaciones_v_created_at_idx" ON "asiste_qr"."_automatizaciones_v" USING btree ("created_at");
  CREATE INDEX "_automatizaciones_v_updated_at_idx" ON "asiste_qr"."_automatizaciones_v" USING btree ("updated_at");
  CREATE INDEX "_automatizaciones_v_rels_order_idx" ON "asiste_qr"."_automatizaciones_v_rels" USING btree ("order");
  CREATE INDEX "_automatizaciones_v_rels_parent_idx" ON "asiste_qr"."_automatizaciones_v_rels" USING btree ("parent_id");
  CREATE INDEX "_automatizaciones_v_rels_path_idx" ON "asiste_qr"."_automatizaciones_v_rels" USING btree ("path");
  CREATE INDEX "_automatizaciones_v_rels_admins_id_idx" ON "asiste_qr"."_automatizaciones_v_rels" USING btree ("admins_id");
  CREATE INDEX "_automatizaciones_v_rels_users_id_idx" ON "asiste_qr"."_automatizaciones_v_rels" USING btree ("users_id");
  CREATE INDEX "auditoria_actor_idx" ON "asiste_qr"."auditoria" USING btree ("actor_id");
  CREATE INDEX "auditoria_action_idx" ON "asiste_qr"."auditoria" USING btree ("action");
  CREATE INDEX "auditoria_updated_at_idx" ON "asiste_qr"."auditoria" USING btree ("updated_at");
  CREATE INDEX "auditoria_created_at_idx" ON "asiste_qr"."auditoria" USING btree ("created_at");
  CREATE INDEX "auditoria_rels_order_idx" ON "asiste_qr"."auditoria_rels" USING btree ("order");
  CREATE INDEX "auditoria_rels_parent_idx" ON "asiste_qr"."auditoria_rels" USING btree ("parent_id");
  CREATE INDEX "auditoria_rels_path_idx" ON "asiste_qr"."auditoria_rels" USING btree ("path");
  CREATE INDEX "auditoria_rels_admins_id_idx" ON "asiste_qr"."auditoria_rels" USING btree ("admins_id");
  CREATE INDEX "auditoria_rels_users_id_idx" ON "asiste_qr"."auditoria_rels" USING btree ("users_id");
  CREATE INDEX "_auditoria_v_parent_idx" ON "asiste_qr"."_auditoria_v" USING btree ("parent_id");
  CREATE INDEX "_auditoria_v_version_version_actor_idx" ON "asiste_qr"."_auditoria_v" USING btree ("version_actor_id");
  CREATE INDEX "_auditoria_v_version_version_action_idx" ON "asiste_qr"."_auditoria_v" USING btree ("version_action");
  CREATE INDEX "_auditoria_v_version_version_updated_at_idx" ON "asiste_qr"."_auditoria_v" USING btree ("version_updated_at");
  CREATE INDEX "_auditoria_v_version_version_created_at_idx" ON "asiste_qr"."_auditoria_v" USING btree ("version_created_at");
  CREATE INDEX "_auditoria_v_created_at_idx" ON "asiste_qr"."_auditoria_v" USING btree ("created_at");
  CREATE INDEX "_auditoria_v_updated_at_idx" ON "asiste_qr"."_auditoria_v" USING btree ("updated_at");
  CREATE INDEX "_auditoria_v_rels_order_idx" ON "asiste_qr"."_auditoria_v_rels" USING btree ("order");
  CREATE INDEX "_auditoria_v_rels_parent_idx" ON "asiste_qr"."_auditoria_v_rels" USING btree ("parent_id");
  CREATE INDEX "_auditoria_v_rels_path_idx" ON "asiste_qr"."_auditoria_v_rels" USING btree ("path");
  CREATE INDEX "_auditoria_v_rels_admins_id_idx" ON "asiste_qr"."_auditoria_v_rels" USING btree ("admins_id");
  CREATE INDEX "_auditoria_v_rels_users_id_idx" ON "asiste_qr"."_auditoria_v_rels" USING btree ("users_id");
  CREATE INDEX "media__h_folders_idx" ON "asiste_qr"."media" USING btree ("_h_folders_id");
  CREATE INDEX "media_updated_at_idx" ON "asiste_qr"."media" USING btree ("updated_at");
  CREATE INDEX "media_created_at_idx" ON "asiste_qr"."media" USING btree ("created_at");
  CREATE UNIQUE INDEX "media_filename_idx" ON "asiste_qr"."media" USING btree ("filename");
  CREATE INDEX "media_original_original_filename_idx" ON "asiste_qr"."media" USING btree ("original_filename");
  CREATE INDEX "media_rels_order_idx" ON "asiste_qr"."media_rels" USING btree ("order");
  CREATE INDEX "media_rels_parent_idx" ON "asiste_qr"."media_rels" USING btree ("parent_id");
  CREATE INDEX "media_rels_path_idx" ON "asiste_qr"."media_rels" USING btree ("path");
  CREATE INDEX "media_rels_tags_id_idx" ON "asiste_qr"."media_rels" USING btree ("tags_id");
  CREATE INDEX "media_rels_admins_id_idx" ON "asiste_qr"."media_rels" USING btree ("admins_id");
  CREATE INDEX "media_rels_users_id_idx" ON "asiste_qr"."media_rels" USING btree ("users_id");
  CREATE INDEX "_media_v_parent_idx" ON "asiste_qr"."_media_v" USING btree ("parent_id");
  CREATE INDEX "_media_v_version_version__h_folders_idx" ON "asiste_qr"."_media_v" USING btree ("version__h_folders_id");
  CREATE INDEX "_media_v_version_version_updated_at_idx" ON "asiste_qr"."_media_v" USING btree ("version_updated_at");
  CREATE INDEX "_media_v_version_version_created_at_idx" ON "asiste_qr"."_media_v" USING btree ("version_created_at");
  CREATE INDEX "_media_v_version_version_filename_idx" ON "asiste_qr"."_media_v" USING btree ("version_filename");
  CREATE INDEX "_media_v_version_original_version_original_filename_idx" ON "asiste_qr"."_media_v" USING btree ("version_original_filename");
  CREATE INDEX "_media_v_created_at_idx" ON "asiste_qr"."_media_v" USING btree ("created_at");
  CREATE INDEX "_media_v_updated_at_idx" ON "asiste_qr"."_media_v" USING btree ("updated_at");
  CREATE INDEX "_media_v_rels_order_idx" ON "asiste_qr"."_media_v_rels" USING btree ("order");
  CREATE INDEX "_media_v_rels_parent_idx" ON "asiste_qr"."_media_v_rels" USING btree ("parent_id");
  CREATE INDEX "_media_v_rels_path_idx" ON "asiste_qr"."_media_v_rels" USING btree ("path");
  CREATE INDEX "_media_v_rels_tags_id_idx" ON "asiste_qr"."_media_v_rels" USING btree ("tags_id");
  CREATE INDEX "_media_v_rels_admins_id_idx" ON "asiste_qr"."_media_v_rels" USING btree ("admins_id");
  CREATE INDEX "_media_v_rels_users_id_idx" ON "asiste_qr"."_media_v_rels" USING btree ("users_id");
  CREATE INDEX "folders__h_folders_idx" ON "asiste_qr"."folders" USING btree ("_h_folders_id");
  CREATE INDEX "folders_updated_at_idx" ON "asiste_qr"."folders" USING btree ("updated_at");
  CREATE INDEX "folders_created_at_idx" ON "asiste_qr"."folders" USING btree ("created_at");
  CREATE INDEX "folders_rels_order_idx" ON "asiste_qr"."folders_rels" USING btree ("order");
  CREATE INDEX "folders_rels_parent_idx" ON "asiste_qr"."folders_rels" USING btree ("parent_id");
  CREATE INDEX "folders_rels_path_idx" ON "asiste_qr"."folders_rels" USING btree ("path");
  CREATE INDEX "folders_rels_admins_id_idx" ON "asiste_qr"."folders_rels" USING btree ("admins_id");
  CREATE INDEX "folders_rels_users_id_idx" ON "asiste_qr"."folders_rels" USING btree ("users_id");
  CREATE INDEX "_folders_v_parent_idx" ON "asiste_qr"."_folders_v" USING btree ("parent_id");
  CREATE INDEX "_folders_v_version_version__h_folders_idx" ON "asiste_qr"."_folders_v" USING btree ("version__h_folders_id");
  CREATE INDEX "_folders_v_version_version_updated_at_idx" ON "asiste_qr"."_folders_v" USING btree ("version_updated_at");
  CREATE INDEX "_folders_v_version_version_created_at_idx" ON "asiste_qr"."_folders_v" USING btree ("version_created_at");
  CREATE INDEX "_folders_v_created_at_idx" ON "asiste_qr"."_folders_v" USING btree ("created_at");
  CREATE INDEX "_folders_v_updated_at_idx" ON "asiste_qr"."_folders_v" USING btree ("updated_at");
  CREATE INDEX "_folders_v_rels_order_idx" ON "asiste_qr"."_folders_v_rels" USING btree ("order");
  CREATE INDEX "_folders_v_rels_parent_idx" ON "asiste_qr"."_folders_v_rels" USING btree ("parent_id");
  CREATE INDEX "_folders_v_rels_path_idx" ON "asiste_qr"."_folders_v_rels" USING btree ("path");
  CREATE INDEX "_folders_v_rels_admins_id_idx" ON "asiste_qr"."_folders_v_rels" USING btree ("admins_id");
  CREATE INDEX "_folders_v_rels_users_id_idx" ON "asiste_qr"."_folders_v_rels" USING btree ("users_id");
  CREATE INDEX "tags__h_tags_idx" ON "asiste_qr"."tags" USING btree ("_h_tags_id");
  CREATE INDEX "tags_updated_at_idx" ON "asiste_qr"."tags" USING btree ("updated_at");
  CREATE INDEX "tags_created_at_idx" ON "asiste_qr"."tags" USING btree ("created_at");
  CREATE INDEX "tags_rels_order_idx" ON "asiste_qr"."tags_rels" USING btree ("order");
  CREATE INDEX "tags_rels_parent_idx" ON "asiste_qr"."tags_rels" USING btree ("parent_id");
  CREATE INDEX "tags_rels_path_idx" ON "asiste_qr"."tags_rels" USING btree ("path");
  CREATE INDEX "tags_rels_admins_id_idx" ON "asiste_qr"."tags_rels" USING btree ("admins_id");
  CREATE INDEX "tags_rels_users_id_idx" ON "asiste_qr"."tags_rels" USING btree ("users_id");
  CREATE INDEX "_tags_v_parent_idx" ON "asiste_qr"."_tags_v" USING btree ("parent_id");
  CREATE INDEX "_tags_v_version_version__h_tags_idx" ON "asiste_qr"."_tags_v" USING btree ("version__h_tags_id");
  CREATE INDEX "_tags_v_version_version_updated_at_idx" ON "asiste_qr"."_tags_v" USING btree ("version_updated_at");
  CREATE INDEX "_tags_v_version_version_created_at_idx" ON "asiste_qr"."_tags_v" USING btree ("version_created_at");
  CREATE INDEX "_tags_v_created_at_idx" ON "asiste_qr"."_tags_v" USING btree ("created_at");
  CREATE INDEX "_tags_v_updated_at_idx" ON "asiste_qr"."_tags_v" USING btree ("updated_at");
  CREATE INDEX "_tags_v_rels_order_idx" ON "asiste_qr"."_tags_v_rels" USING btree ("order");
  CREATE INDEX "_tags_v_rels_parent_idx" ON "asiste_qr"."_tags_v_rels" USING btree ("parent_id");
  CREATE INDEX "_tags_v_rels_path_idx" ON "asiste_qr"."_tags_v_rels" USING btree ("path");
  CREATE INDEX "_tags_v_rels_admins_id_idx" ON "asiste_qr"."_tags_v_rels" USING btree ("admins_id");
  CREATE INDEX "_tags_v_rels_users_id_idx" ON "asiste_qr"."_tags_v_rels" USING btree ("users_id");
  CREATE UNIQUE INDEX "payload_kv_key_idx" ON "asiste_qr"."payload_kv" USING btree ("key");
  CREATE INDEX "payload_jobs_log_order_idx" ON "asiste_qr"."payload_jobs_log" USING btree ("_order");
  CREATE INDEX "payload_jobs_log_parent_id_idx" ON "asiste_qr"."payload_jobs_log" USING btree ("_parent_id");
  CREATE INDEX "payload_jobs_completed_at_idx" ON "asiste_qr"."payload_jobs" USING btree ("completed_at");
  CREATE INDEX "payload_jobs_total_tried_idx" ON "asiste_qr"."payload_jobs" USING btree ("total_tried");
  CREATE INDEX "payload_jobs_has_error_idx" ON "asiste_qr"."payload_jobs" USING btree ("has_error");
  CREATE INDEX "payload_jobs_task_slug_idx" ON "asiste_qr"."payload_jobs" USING btree ("task_slug");
  CREATE INDEX "payload_jobs_queue_idx" ON "asiste_qr"."payload_jobs" USING btree ("queue");
  CREATE INDEX "payload_jobs_wait_until_idx" ON "asiste_qr"."payload_jobs" USING btree ("wait_until");
  CREATE INDEX "payload_jobs_processing_until_idx" ON "asiste_qr"."payload_jobs" USING btree ("processing_until");
  CREATE INDEX "payload_jobs_concurrency_key_idx" ON "asiste_qr"."payload_jobs" USING btree ("concurrency_key");
  CREATE INDEX "payload_jobs_updated_at_idx" ON "asiste_qr"."payload_jobs" USING btree ("updated_at");
  CREATE INDEX "payload_jobs_created_at_idx" ON "asiste_qr"."payload_jobs" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_global_slug_idx" ON "asiste_qr"."payload_locked_documents" USING btree ("global_slug");
  CREATE INDEX "payload_locked_documents_updated_at_idx" ON "asiste_qr"."payload_locked_documents" USING btree ("updated_at");
  CREATE INDEX "payload_locked_documents_created_at_idx" ON "asiste_qr"."payload_locked_documents" USING btree ("created_at");
  CREATE INDEX "payload_locked_documents_rels_order_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("order");
  CREATE INDEX "payload_locked_documents_rels_parent_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("parent_id");
  CREATE INDEX "payload_locked_documents_rels_path_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("path");
  CREATE INDEX "payload_locked_documents_rels_admins_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("admins_id");
  CREATE INDEX "payload_locked_documents_rels_users_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("users_id");
  CREATE INDEX "payload_locked_documents_rels_estudiantes_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("estudiantes_id");
  CREATE INDEX "payload_locked_documents_rels_docentes_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("docentes_id");
  CREATE INDEX "payload_locked_documents_rels_cursos_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("cursos_id");
  CREATE INDEX "payload_locked_documents_rels_matriculas_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("matriculas_id");
  CREATE INDEX "payload_locked_documents_rels_horarios_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("horarios_id");
  CREATE INDEX "payload_locked_documents_rels_calendario_academico_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("calendario_academico_id");
  CREATE INDEX "payload_locked_documents_rels_sesiones_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("sesiones_id");
  CREATE INDEX "payload_locked_documents_rels_codigos_qr_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("codigos_qr_id");
  CREATE INDEX "payload_locked_documents_rels_asistencias_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("asistencias_id");
  CREATE INDEX "payload_locked_documents_rels_eventos_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("eventos_id");
  CREATE INDEX "payload_locked_documents_rels_inscripciones_eventos_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("inscripciones_eventos_id");
  CREATE INDEX "payload_locked_documents_rels_notificaciones_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("notificaciones_id");
  CREATE INDEX "payload_locked_documents_rels_automatizaciones_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("automatizaciones_id");
  CREATE INDEX "payload_locked_documents_rels_auditoria_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("auditoria_id");
  CREATE INDEX "payload_locked_documents_rels_media_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("media_id");
  CREATE INDEX "payload_locked_documents_rels_folders_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("folders_id");
  CREATE INDEX "payload_locked_documents_rels_tags_id_idx" ON "asiste_qr"."payload_locked_documents_rels" USING btree ("tags_id");
  CREATE INDEX "payload_preferences_key_idx" ON "asiste_qr"."payload_preferences" USING btree ("key");
  CREATE INDEX "payload_preferences_updated_at_idx" ON "asiste_qr"."payload_preferences" USING btree ("updated_at");
  CREATE INDEX "payload_preferences_created_at_idx" ON "asiste_qr"."payload_preferences" USING btree ("created_at");
  CREATE INDEX "payload_preferences_rels_order_idx" ON "asiste_qr"."payload_preferences_rels" USING btree ("order");
  CREATE INDEX "payload_preferences_rels_parent_idx" ON "asiste_qr"."payload_preferences_rels" USING btree ("parent_id");
  CREATE INDEX "payload_preferences_rels_path_idx" ON "asiste_qr"."payload_preferences_rels" USING btree ("path");
  CREATE INDEX "payload_preferences_rels_admins_id_idx" ON "asiste_qr"."payload_preferences_rels" USING btree ("admins_id");
  CREATE INDEX "payload_preferences_rels_users_id_idx" ON "asiste_qr"."payload_preferences_rels" USING btree ("users_id");
  CREATE INDEX "payload_migrations_updated_at_idx" ON "asiste_qr"."payload_migrations" USING btree ("updated_at");
  CREATE INDEX "payload_migrations_created_at_idx" ON "asiste_qr"."payload_migrations" USING btree ("created_at");
  CREATE INDEX "payload_llm_instructions_entity_slug_idx" ON "asiste_qr"."payload_llm_instructions" USING btree ("entity_slug");
  CREATE INDEX "payload_llm_instructions_updated_at_idx" ON "asiste_qr"."payload_llm_instructions" USING btree ("updated_at");
  CREATE INDEX "payload_llm_instructions_created_at_idx" ON "asiste_qr"."payload_llm_instructions" USING btree ("created_at");
  CREATE INDEX "payload_llm_instructions_rels_order_idx" ON "asiste_qr"."payload_llm_instructions_rels" USING btree ("order");
  CREATE INDEX "payload_llm_instructions_rels_parent_idx" ON "asiste_qr"."payload_llm_instructions_rels" USING btree ("parent_id");
  CREATE INDEX "payload_llm_instructions_rels_path_idx" ON "asiste_qr"."payload_llm_instructions_rels" USING btree ("path");
  CREATE INDEX "payload_llm_instructions_rels_admins_id_idx" ON "asiste_qr"."payload_llm_instructions_rels" USING btree ("admins_id");
  CREATE INDEX "payload_llm_instructions_rels_users_id_idx" ON "asiste_qr"."payload_llm_instructions_rels" USING btree ("users_id");
  CREATE INDEX "attendance_settings_rels_order_idx" ON "asiste_qr"."attendance_settings_rels" USING btree ("order");
  CREATE INDEX "attendance_settings_rels_parent_idx" ON "asiste_qr"."attendance_settings_rels" USING btree ("parent_id");
  CREATE INDEX "attendance_settings_rels_path_idx" ON "asiste_qr"."attendance_settings_rels" USING btree ("path");
  CREATE INDEX "attendance_settings_rels_admins_id_idx" ON "asiste_qr"."attendance_settings_rels" USING btree ("admins_id");
  CREATE INDEX "attendance_settings_rels_users_id_idx" ON "asiste_qr"."attendance_settings_rels" USING btree ("users_id");
  CREATE INDEX "_attendance_settings_v_created_at_idx" ON "asiste_qr"."_attendance_settings_v" USING btree ("created_at");
  CREATE INDEX "_attendance_settings_v_updated_at_idx" ON "asiste_qr"."_attendance_settings_v" USING btree ("updated_at");
  CREATE INDEX "_attendance_settings_v_rels_order_idx" ON "asiste_qr"."_attendance_settings_v_rels" USING btree ("order");
  CREATE INDEX "_attendance_settings_v_rels_parent_idx" ON "asiste_qr"."_attendance_settings_v_rels" USING btree ("parent_id");
  CREATE INDEX "_attendance_settings_v_rels_path_idx" ON "asiste_qr"."_attendance_settings_v_rels" USING btree ("path");
  CREATE INDEX "_attendance_settings_v_rels_admins_id_idx" ON "asiste_qr"."_attendance_settings_v_rels" USING btree ("admins_id");
  CREATE INDEX "_attendance_settings_v_rels_users_id_idx" ON "asiste_qr"."_attendance_settings_v_rels" USING btree ("users_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   DROP TABLE "asiste_qr"."admins_sessions" CASCADE;
  DROP TABLE "asiste_qr"."admins" CASCADE;
  DROP TABLE "asiste_qr"."admins_rels" CASCADE;
  DROP TABLE "asiste_qr"."users" CASCADE;
  DROP TABLE "asiste_qr"."users_rels" CASCADE;
  DROP TABLE "asiste_qr"."_users_v" CASCADE;
  DROP TABLE "asiste_qr"."_users_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."estudiantes" CASCADE;
  DROP TABLE "asiste_qr"."estudiantes_rels" CASCADE;
  DROP TABLE "asiste_qr"."_estudiantes_v" CASCADE;
  DROP TABLE "asiste_qr"."_estudiantes_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."docentes" CASCADE;
  DROP TABLE "asiste_qr"."docentes_rels" CASCADE;
  DROP TABLE "asiste_qr"."_docentes_v" CASCADE;
  DROP TABLE "asiste_qr"."_docentes_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."cursos" CASCADE;
  DROP TABLE "asiste_qr"."cursos_rels" CASCADE;
  DROP TABLE "asiste_qr"."_cursos_v" CASCADE;
  DROP TABLE "asiste_qr"."_cursos_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."matriculas" CASCADE;
  DROP TABLE "asiste_qr"."matriculas_rels" CASCADE;
  DROP TABLE "asiste_qr"."_matriculas_v" CASCADE;
  DROP TABLE "asiste_qr"."_matriculas_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."horarios" CASCADE;
  DROP TABLE "asiste_qr"."horarios_rels" CASCADE;
  DROP TABLE "asiste_qr"."_horarios_v" CASCADE;
  DROP TABLE "asiste_qr"."_horarios_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."calendario_academico" CASCADE;
  DROP TABLE "asiste_qr"."calendario_academico_rels" CASCADE;
  DROP TABLE "asiste_qr"."_calendario_academico_v" CASCADE;
  DROP TABLE "asiste_qr"."_calendario_academico_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."sesiones" CASCADE;
  DROP TABLE "asiste_qr"."sesiones_rels" CASCADE;
  DROP TABLE "asiste_qr"."_sesiones_v" CASCADE;
  DROP TABLE "asiste_qr"."_sesiones_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."codigos_qr" CASCADE;
  DROP TABLE "asiste_qr"."codigos_qr_rels" CASCADE;
  DROP TABLE "asiste_qr"."_codigos_qr_v" CASCADE;
  DROP TABLE "asiste_qr"."_codigos_qr_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."asistencias" CASCADE;
  DROP TABLE "asiste_qr"."asistencias_rels" CASCADE;
  DROP TABLE "asiste_qr"."_asistencias_v" CASCADE;
  DROP TABLE "asiste_qr"."_asistencias_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."eventos" CASCADE;
  DROP TABLE "asiste_qr"."eventos_rels" CASCADE;
  DROP TABLE "asiste_qr"."_eventos_v" CASCADE;
  DROP TABLE "asiste_qr"."_eventos_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."inscripciones_eventos" CASCADE;
  DROP TABLE "asiste_qr"."inscripciones_eventos_rels" CASCADE;
  DROP TABLE "asiste_qr"."_inscripciones_eventos_v" CASCADE;
  DROP TABLE "asiste_qr"."_inscripciones_eventos_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."notificaciones" CASCADE;
  DROP TABLE "asiste_qr"."notificaciones_rels" CASCADE;
  DROP TABLE "asiste_qr"."_notificaciones_v" CASCADE;
  DROP TABLE "asiste_qr"."_notificaciones_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."automatizaciones" CASCADE;
  DROP TABLE "asiste_qr"."automatizaciones_rels" CASCADE;
  DROP TABLE "asiste_qr"."_automatizaciones_v" CASCADE;
  DROP TABLE "asiste_qr"."_automatizaciones_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."auditoria" CASCADE;
  DROP TABLE "asiste_qr"."auditoria_rels" CASCADE;
  DROP TABLE "asiste_qr"."_auditoria_v" CASCADE;
  DROP TABLE "asiste_qr"."_auditoria_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."media" CASCADE;
  DROP TABLE "asiste_qr"."media_rels" CASCADE;
  DROP TABLE "asiste_qr"."_media_v" CASCADE;
  DROP TABLE "asiste_qr"."_media_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."folders" CASCADE;
  DROP TABLE "asiste_qr"."folders_rels" CASCADE;
  DROP TABLE "asiste_qr"."_folders_v" CASCADE;
  DROP TABLE "asiste_qr"."_folders_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."tags" CASCADE;
  DROP TABLE "asiste_qr"."tags_rels" CASCADE;
  DROP TABLE "asiste_qr"."_tags_v" CASCADE;
  DROP TABLE "asiste_qr"."_tags_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."payload_kv" CASCADE;
  DROP TABLE "asiste_qr"."payload_jobs_log" CASCADE;
  DROP TABLE "asiste_qr"."payload_jobs" CASCADE;
  DROP TABLE "asiste_qr"."payload_locked_documents" CASCADE;
  DROP TABLE "asiste_qr"."payload_locked_documents_rels" CASCADE;
  DROP TABLE "asiste_qr"."payload_preferences" CASCADE;
  DROP TABLE "asiste_qr"."payload_preferences_rels" CASCADE;
  DROP TABLE "asiste_qr"."payload_migrations" CASCADE;
  DROP TABLE "asiste_qr"."payload_llm_instructions" CASCADE;
  DROP TABLE "asiste_qr"."payload_llm_instructions_rels" CASCADE;
  DROP TABLE "asiste_qr"."attendance_settings" CASCADE;
  DROP TABLE "asiste_qr"."attendance_settings_rels" CASCADE;
  DROP TABLE "asiste_qr"."_attendance_settings_v" CASCADE;
  DROP TABLE "asiste_qr"."_attendance_settings_v_rels" CASCADE;
  DROP TABLE "asiste_qr"."payload_jobs_stats" CASCADE;
  DROP TYPE "asiste_qr"."_locales";
  DROP TYPE "asiste_qr"."enum_users_role";
  DROP TYPE "asiste_qr"."enum_users_status";
  DROP TYPE "asiste_qr"."enum__users_v_version_role";
  DROP TYPE "asiste_qr"."enum__users_v_version_status";
  DROP TYPE "asiste_qr"."enum_estudiantes_status";
  DROP TYPE "asiste_qr"."enum__estudiantes_v_version_status";
  DROP TYPE "asiste_qr"."enum_docentes_status";
  DROP TYPE "asiste_qr"."enum__docentes_v_version_status";
  DROP TYPE "asiste_qr"."enum_cursos_status";
  DROP TYPE "asiste_qr"."enum__cursos_v_version_status";
  DROP TYPE "asiste_qr"."enum_matriculas_status";
  DROP TYPE "asiste_qr"."enum__matriculas_v_version_status";
  DROP TYPE "asiste_qr"."enum_horarios_day";
  DROP TYPE "asiste_qr"."enum__horarios_v_version_day";
  DROP TYPE "asiste_qr"."enum_calendario_academico_kind";
  DROP TYPE "asiste_qr"."enum__calendario_academico_v_version_kind";
  DROP TYPE "asiste_qr"."enum_sesiones_status";
  DROP TYPE "asiste_qr"."enum_sesiones_source";
  DROP TYPE "asiste_qr"."enum_sesiones_automation_status";
  DROP TYPE "asiste_qr"."enum__sesiones_v_version_status";
  DROP TYPE "asiste_qr"."enum__sesiones_v_version_source";
  DROP TYPE "asiste_qr"."enum__sesiones_v_version_automation_status";
  DROP TYPE "asiste_qr"."enum_asistencias_attendance_status";
  DROP TYPE "asiste_qr"."enum__asistencias_v_version_attendance_status";
  DROP TYPE "asiste_qr"."enum_eventos_status";
  DROP TYPE "asiste_qr"."enum__eventos_v_version_status";
  DROP TYPE "asiste_qr"."enum_inscripciones_eventos_status";
  DROP TYPE "asiste_qr"."enum__inscripciones_eventos_v_version_status";
  DROP TYPE "asiste_qr"."enum_notificaciones_type";
  DROP TYPE "asiste_qr"."enum__notificaciones_v_version_type";
  DROP TYPE "asiste_qr"."enum_automatizaciones_kind";
  DROP TYPE "asiste_qr"."enum__automatizaciones_v_version_kind";
  DROP TYPE "asiste_qr"."enum_payload_jobs_log_task_slug";
  DROP TYPE "asiste_qr"."enum_payload_jobs_log_state";
  DROP TYPE "asiste_qr"."enum_payload_jobs_log_parent_task_slug";
  DROP TYPE "asiste_qr"."enum_payload_jobs_task_slug";
  DROP TYPE "asiste_qr"."enum_payload_llm_instructions_entity_type";
  DROP TYPE "asiste_qr"."enum_attendance_settings_timezone";
  DROP TYPE "asiste_qr"."enum__attendance_settings_v_version_timezone";`)
}
