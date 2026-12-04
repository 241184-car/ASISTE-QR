#!/usr/bin/env node
// Cross-platform `next start` launcher.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next')

const port = process.env.PORT || '3000'
const env = { ...process.env }
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --no-deprecation`.trim()

const child = spawn(process.execPath, [nextBin, 'start', '--port', port], {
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
