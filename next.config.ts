import type { NextConfig } from 'next'

// `firebase-admin` ya viene externalizado por defecto en Next.js, pero se
// declara explícitamente junto con `jwks-rsa` para que Turbopack nunca los
// empaquete: jwks-rsa 4.x es CommonJS y resuelve `jose` mediante require().
// Con `jose` fijado en 5.10.0 (ver pnpm-workspace.yaml) la resolución es CJS y
// funciona en cualquier runtime de Vercel.
const nextConfig: NextConfig = {
  turbopack: { root: import.meta.dirname },
  serverExternalPackages: ['firebase-admin', 'jwks-rsa'],
}

export default nextConfig
