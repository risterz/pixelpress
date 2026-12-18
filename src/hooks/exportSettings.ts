import { TARGET_MAX_BYTES, TARGET_MIN_BYTES } from '../lib/target'
import { outputName } from '../lib/names'
import type { Format, ImageResult } from '../types'

export const DEFAULT_TARGET_KB = 500
export const MIN_TARGET_KB = TARGET_MIN_BYTES / 1000
export const MAX_TARGET_KB = TARGET_MAX_BYTES / 1000
export const DEFAULT_PREFIX = 'image'

export function parseTargetKB(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return
  const bytes = Number(value) * 1000
  if (Number.isSafeInteger(bytes) && bytes >= TARGET_MIN_BYTES && bytes <= TARGET_MAX_BYTES) return bytes
}

export function validSavedTarget(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) &&
    value % 1000 === 0 && value >= TARGET_MIN_BYTES && value <= TARGET_MAX_BYTES
}

export function safePrefix(raw: string): string {
  const cleaned = raw.normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '')
    .replace(/[\s<>:"/\\|?*]+/gu, '-')
    .replace(/-+/g, '-')
    .replace(/^[.\-]+|[.\-]+$/g, '')
    .normalize('NFC')
  let prefix = '', bytes = 0, length = 0
  const encode = new TextEncoder()
  for (const character of cleaned) {
    bytes += encode.encode(character).length
    if (bytes > 120 || ++length > 64) break
    prefix += character
  }
  prefix = prefix.replace(/[.\-]+$/g, '') || DEFAULT_PREFIX
  return /^(con|prn|aux|nul|conin\$|conout\$|com[1-9]|lpt[1-9])(?:\.|$)/i.test(prefix)
    ? 'image-' + prefix
    : prefix
}

export function numberedName(prefix: string, order: number, format: Format): string {
  return outputName(`${prefix}-${String(order).padStart(3, '0')}.${format}`, format)
}

export function resultFormat(result: ImageResult): Format {
  if (result.blob.type === 'image/jpeg') return 'jpeg'
  return result.blob.type === 'image/png' ? 'png' : 'webp'
}

export function exportName(result: ImageResult, order: number, prefix?: string): string {
  return prefix === undefined ? result.name : numberedName(prefix, order, resultFormat(result))
}

export function exactBytes(bytes: number): string {
  return bytes.toLocaleString() + (bytes === 1 ? ' byte' : ' bytes')
}
