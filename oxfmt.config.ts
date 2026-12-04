import type { OxfmtConfig } from 'oxfmt'

export default {
  ignorePatterns: [
    '**/payload-types.ts',
    'tsconfig.json',
    // Generado por Payload / plataforma: no se formatea a mano.
    'src/app/(payload)/**',
    'src/app/(frontend)/.figma/**',
    '.figma/**',
  ],
  printWidth: 100,
  semi: false,
  singleQuote: true,
  sortPackageJson: false,
  trailingComma: 'all',
} satisfies OxfmtConfig
