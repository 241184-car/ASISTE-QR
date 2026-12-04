#!/usr/bin/env node
// Cross-platform `next start` launcher.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import nextEnv from '@next/env'

const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next')

nextEnv.loadEnvConfig(process.cwd())

const port = process.env.PORT || '3000'
const hostname = process.env.APP_HOST || '0.0.0.0'
const env = { ASISTE_JOB_RUNNER: 'true', ...process.env }
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --no-deprecation`.trim()

const child = spawn(process.execPath, [nextBin, 'start', '--port', port, '--hostname', hostname], {
  stdio: 'inherit',
  env,
})

child.on('error', (error) => {
  console.error('[start] No se pudo iniciar Next.js:', error.message)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
