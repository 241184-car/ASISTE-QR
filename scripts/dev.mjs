#!/usr/bin/env node
// Cross-platform `next dev` launcher.
// Replaces the POSIX `${PORT:-3000}` / `${VAR:-default}` syntax that does not
// work in Windows PowerShell or cmd.exe.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next')

const port = process.env.PORT || '3000'
const hostname = process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0'
const env = { ...process.env }
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --no-deprecation`.trim()

console.log(`[dev] Next.js en http://localhost:${port} (host ${hostname})`)

const child = spawn(process.execPath, [nextBin, 'dev', '--port', port, '--hostname', hostname], {
  stdio: 'inherit',
  env,
})

child.on('error', (error) => {
  console.error('[dev] No se pudo iniciar Next.js:', error.message)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
