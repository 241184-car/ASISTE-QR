import path from 'path'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { postgresAdapter } from '@payloadcms/db-postgres'
import { mcpPlugin } from '@payloadcms/plugin-mcp'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { s3Storage } from '@payloadcms/storage-s3'
import { es as adminLanguage } from '@payloadcms/translations/languages/es'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'
import { Admins } from './backend/collections/admins'
import { collections } from './backend/config/collections'
import { globals } from './backend/config/globals'
import { jobs } from './backend/config/jobs'

const dirname = path.dirname(fileURLToPath(import.meta.url))
const bucket = process.env.SUPABASE_S3_BUCKET
const endpoint = process.env.SUPABASE_S3_ENDPOINT
const region = process.env.SUPABASE_S3_REGION
const accessKeyId = process.env.SUPABASE_S3_ACCESS_KEY_ID
const secretAccessKey = process.env.SUPABASE_S3_SECRET_ACCESS_KEY
const storageEnabled = bucket && endpoint && region && accessKeyId && secretAccessKey

if (!storageEnabled && [bucket, endpoint, region, accessKeyId, secretAccessKey].some(Boolean)) {
  throw new Error('Completa todas las variables SUPABASE_S3_* para habilitar Supabase Storage.')
}

const smtpHost = process.env.SMTP_HOST
const smtpFrom = process.env.SMTP_FROM
const smtpUser = process.env.SMTP_USER
const smtpPassword = process.env.SMTP_PASSWORD
const smtpPort = Number(process.env.SMTP_PORT || 587)

if (
  [smtpHost, smtpFrom, smtpUser, smtpPassword].some(Boolean) &&
  (!smtpHost ||
    !smtpFrom ||
    !process.env.NEXT_PUBLIC_SITE_URL ||
    !Number.isInteger(smtpPort) ||
    smtpPort < 1 ||
    smtpPort > 65535 ||
    Boolean(smtpUser) !== Boolean(smtpPassword))
) {
  throw new Error('Verifica la configuración SMTP y NEXT_PUBLIC_SITE_URL.')
}

export default buildConfig({
  email:
    smtpHost && smtpFrom
      ? await nodemailerAdapter({
          defaultFromAddress: smtpFrom,
          defaultFromName: 'ASISTE QR',
          skipVerify: true,
          transportOptions: {
            host: smtpHost,
            port: smtpPort,
            secure: smtpPort === 465,
            requireTLS: process.env.NODE_ENV === 'production',
            auth: smtpUser && smtpPassword ? { user: smtpUser, pass: smtpPassword } : undefined,
          },
        })
      : () => ({
          name: 'disabled',
          defaultFromAddress: 'asiste-qr@localhost',
          defaultFromName: 'ASISTE QR',
          sendEmail: async () => undefined,
        }),
  secret: process.env.PAYLOAD_SECRET ?? '',
  serverURL: process.env.NEXT_PUBLIC_SITE_URL,
  editor: lexicalEditor(),
  db: postgresAdapter({
    pool: {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL_CA
        ? { ca: process.env.DATABASE_SSL_CA, rejectUnauthorized: true }
        : undefined,
      max: 4,
      connectionTimeoutMillis: 10_000,
    },
    schemaName: 'asiste_qr',
    idType: 'uuid',
    disableCreateDatabase: true,
    migrationDir: path.resolve(dirname, 'migrations'),
    push: false,
  }),
  admin: {
    user: Admins.slug,
    constrainWidth: true,
    dashboard: {
      widgets: [],
      defaultLayout: [
        { widgetSlug: 'activity', width: 'full' },
        { widgetSlug: 'collections', width: 'full' },
      ],
    },
    importMap: { baseDir: dirname },
  },
  i18n: {
    fallbackLanguage: 'es',
    supportedLanguages: { es: adminLanguage },
  },
  collections,
  globals,
  jobs,
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  plugins: [mcpPlugin({})],
  storage: [
    s3Storage({
      enabled: Boolean(storageEnabled),
      bucket: bucket ?? '',
      collections: { media: true },
      config: {
        endpoint,
        region,
        forcePathStyle: true,
        credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
      },
    }),
  ],
})
