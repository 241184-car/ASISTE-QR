/**
 * Repara texto que llegó doblemente codificado (UTF-8 leído como Latin-1) o
 * con marcas de reemplazo típicas de registros antiguos, y normaliza a NFC.
 */
const MOJIBAKE_SEQUENCES: ReadonlyArray<readonly [string, string]> = [
  ['\u00C3\u00A1', 'á'],
  ['\u00C3\u00A9', 'é'],
  ['\u00C3\u00AD', 'í'],
  ['\u00C3\u00B3', 'ó'],
  ['\u00C3\u00BA', 'ú'],
  ['\u00C3\u00B1', 'ñ'],
  ['\u00C3\u00BC', 'ü'],
  ['\u00C3\u0081', 'Á'],
  ['\u00C3\u0089', 'É'],
  ['\u00C3\u008D', 'Í'],
  ['\u00C3\u0093', 'Ó'],
  ['\u00C3\u009A', 'Ú'],
  ['\u00C3\u0091', 'Ñ'],
  ['\u00C3\u009C', 'Ü'],
  ['\u00C2\u00BF', '¿'],
  ['\u00C2\u00A1', '¡'],
  ['\u00C2\u00B7', '·'],
  ['\u00C2\u00B0', '°'],
  ['\u00C2\u00A9', '©'],
  ['\u00C2\u00AE', '®'],
  ['\u00E2\u0080\u0093', '–'],
  ['\u00E2\u0080\u0094', '—'],
  ['\u00E2\u0080\u00A6', '…'],
  ['\u00E2\u0080\u0098', '‘'],
  ['\u00E2\u0080\u0099', '’'],
  ['\u00E2\u0080\u009C', '“'],
  ['\u00E2\u0080\u009D', '”'],
]

function decodeLatin1AsUtf8(text: string): string | null {
  if (!/[\u00C3\u00C2\u00E2]/.test(text)) return null
  const bytes = new Uint8Array(text.length)
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code > 0xff) return null
    bytes[index] = code
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return decoded.includes('\uFFFD') ? null : decoded
  } catch {
    return null
  }
}

export function repairUtf8Text(value: string): string {
  if (!value) return ''
  let text = value
  for (let pass = 0; pass < 2; pass += 1) {
    let changed = false
    for (const [broken, fixed] of MOJIBAKE_SEQUENCES) {
      if (!text.includes(broken)) continue
      text = text.split(broken).join(fixed)
      changed = true
    }
    if (!changed) break
  }
  const decoded = decodeLatin1AsUtf8(text)
  if (decoded) text = decoded
  return text.normalize('NFC')
}

export function normalizeText(value: string): string {
  return repairUtf8Text(value).replace(/\s+/g, ' ').trim()
}
