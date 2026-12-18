import { useEffect, useState } from 'react'
import type { Format, Settings } from '../types'
import { EXACT_MIN_SIDE, EXACT_MAX_SIDE } from '../lib'
import { validSavedTarget } from './exportSettings'

export type Theme = 'light' | 'dark' | 'system'
export const MAX_EDGE_OPTIONS = [0, 800, 1280, 1920, 2048, 2560, 3840]
const key = 'pixelpress:preferences:v1'
const defaults: Settings = { format: 'webp', quality: .82, maxEdge: 2048 }

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}
export function validExactSide(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= EXACT_MIN_SIDE && value <= EXACT_MAX_SIDE
}
export function savedSettings(value: unknown, strict = false): Settings | undefined {
  const s = record(value)
  if (!s) return
  const { format, quality, maxEdge, targetBytes } = s
  if (typeof format !== 'string' || !['jpeg', 'png', 'webp'].includes(format) ||
      typeof quality !== 'number' || !Number.isFinite(quality) || quality < .1 || quality > 1 ||
      typeof maxEdge !== 'number' || !MAX_EDGE_OPTIONS.includes(maxEdge)) return
  const exact = record(s.exact)
  const clean: Settings = { format: format as Format, quality, maxEdge }
  if (validSavedTarget(targetBytes)) clean.targetBytes = targetBytes
  else if (strict && targetBytes !== undefined) return
  if (exact && validExactSide(exact.width) && validExactSide(exact.height) && (exact.mode === 'cover' || exact.mode === 'contain')) {
    clean.exact = { width: exact.width, height: exact.height, mode: exact.mode }
  } else if (strict && s.exact !== undefined) return
  return clean
}
function read(): { settings: Settings; theme: Theme } {
  try {
    const stored = localStorage.getItem(key)
    const raw = stored && stored.length <= 4000 ? record(JSON.parse(stored)) : undefined
    if (raw?.v === 1) return {
      theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : 'system',
      settings: savedSettings(raw.settings) ?? defaults,
    }
  } catch { /* Malformed or unavailable storage shouldn't prevent app use. */ }
  return { settings: defaults, theme: 'system' }
}
export function usePreferences() {
  const [initial] = useState(read)
  const [settings, setSettings] = useState<Settings>(initial.settings)
  const [theme, setTheme] = useState<Theme>(initial.theme)
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(key, JSON.stringify({ v: 1, settings: savedSettings(settings) ?? defaults, theme })) }
    catch { /* Settings still work without browser storage. */ }
  }, [theme, settings])
  return { settings, setSettings, theme, setTheme }
}
