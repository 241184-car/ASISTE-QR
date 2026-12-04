#!/usr/bin/env node
// Cross-platform launcher for local CLI binaries.
// Resolving the real JS entry point avoids the Windows `.cmd` shell shim (and
// its Node deprecation warning); unknown commands still fall back to PATH.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const [command, ...args] = process.argv.slice(2)

if (!command) {
  console.error('Usage: node scripts/run.mjs <command> [...args]')
  process.exit(1)
}

const binaries = {
  next: () => require.resolve('next/dist/bin/next'),
  payload: () => require.resolve('payload/bin.js'),
}

let entryPoint = null
try {
  entryPoint = binaries[command]?.() ?? null
} catch {
  entryPoint = null
}

const env = { ...process.env }
env.NODE_OPTIONS = `${env.NODE_OPTIONS || ''} --no-deprecation`.trim()

const child = entryPoint
  ? spawn(process.execPath, [entryPoint, ...args], { stdio: 'inherit', env })
  : spawn(command, args, {
      stdio: 'inherit',
      env,
      shell: process.platform === 'win32',
    })

child.on('error', (error) => {
  console.error(`[run] No se pudo ejecutar "${command}":`, error.message)
  process.exit(1)
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
