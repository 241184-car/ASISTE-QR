import type { OxfmtConfig } from 'oxfmt'

export default {
  ignorePatterns: [
    'tsconfig.json',
    'src/migrations/**',
    // Archivos gestionados por Figma.
    'src/app/(frontend)/.figma/**',
    '.figma/**',
  ],
  printWidth: 100,
  semi: false,
  singleQuote: true,
  sortPackageJson: false,
  trailingComma: 'all',
} satisfies OxfmtConfig
