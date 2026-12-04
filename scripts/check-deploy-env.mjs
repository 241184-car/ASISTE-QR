import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd())

const required = [
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'NEXT_PUBLIC_SITE_URL',
  'SUPABASE_S3_BUCKET',
  'SUPABASE_S3_ENDPOINT',
  'SUPABASE_S3_REGION',
  'SUPABASE_S3_ACCESS_KEY_ID',
  'SUPABASE_S3_SECRET_ACCESS_KEY',
  'CRON_SECRET',
]

const missing = required.filter((name) => !process.env[name]?.trim())
const issues = missing.map((name) => `${name} falta`)

for (const [name, protocols] of [
  ['DATABASE_URL', ['postgres:', 'postgresql:']],
  ['NEXT_PUBLIC_SITE_URL', ['https:', 'http:']],
  ['SUPABASE_S3_ENDPOINT', ['https:']],
]) {
  const value = process.env[name]
  if (!value?.trim()) continue
  const url = URL.canParse(value) ? new URL(value) : null
  if (!url || !protocols.includes(url.protocol)) {
    issues.push(`${name} tiene un formato inválido`)
  } else if (
    name === 'NEXT_PUBLIC_SITE_URL' &&
    (url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)))
  ) {
    issues.push('NEXT_PUBLIC_SITE_URL debe ser el origen HTTPS, o HTTP en localhost')
  }
}

for (const name of ['CRON_SECRET', 'PAYLOAD_SECRET']) {
  if (process.env[name] && process.env[name].length < 32)
    issues.push(`${name} debe tener al menos 32 caracteres`)
}
if (process.env.CRON_SECRET && process.env.CRON_SECRET === process.env.PAYLOAD_SECRET) {
  issues.push('CRON_SECRET y PAYLOAD_SECRET deben ser diferentes')
}

if (issues.length) {
  for (const issue of issues) console.error(issue)
  process.exitCode = 1
} else {
  console.log('Configuración de Supabase, Storage y cron presente. Falta comprobar las conexiones.')
}
