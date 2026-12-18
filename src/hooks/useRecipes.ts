import { useRef, useState } from 'react'
import type { Settings } from '../types'
import { savedSettings } from './usePreferences'

export const MAX_RECIPES = 12
const KEY = 'pixelpress:recipes:v1'
type Recipe = { name: string; settings: Settings }
type View = { recipes: Recipe[]; storage: 'available' | 'damaged' | 'unavailable' }
type SaveResult = { name: string } | { error: string }
function nameOf(value: unknown) {
  if (typeof value !== 'string' || value.length > 160) return undefined
  const name = value.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, '').trim().replace(/\s+/gu, ' ')
  return name && Array.from(name).length <= 40 ? name : undefined
}
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
function read(): View {
  let raw: string | null
  try { raw = localStorage.getItem(KEY) }
  catch { return { recipes: [], storage: 'unavailable' } }
  if (raw === null) return { recipes: [], storage: 'available' }
  try {
    const parsed = raw.length <= 25000 ? JSON.parse(raw) : null
    if (parsed?.v !== 1 || !Array.isArray(parsed.recipes)) return { recipes: [], storage: 'damaged' }
    const recipes: Recipe[] = []
    for (const entry of parsed.recipes) {
      if (recipes.length === MAX_RECIPES) break
      const name = nameOf(entry?.name), settings = savedSettings(entry?.settings, true)
      if (name && settings && !recipes.some(r => sameName(r.name, name))) recipes.push({ name, settings })
    }
    return { recipes, storage: recipes.length === parsed.recipes.length ? 'available' : 'damaged' }
  } catch { return { recipes: [], storage: 'damaged' } }
}
export function useRecipes() {
  const [view, setView] = useState(read)
  const current = useRef(view)
  function store(recipes: Recipe[]) {
    let storage: View['storage'] = 'available'
    try { localStorage.setItem(KEY, JSON.stringify({ v: 1, recipes })) }
    catch { storage = 'unavailable' }
    current.current = { recipes, storage }
    setView(current.current)
  }
  function save(rawName: string, rawSettings: Settings): SaveResult {
    const name = nameOf(rawName), settings = savedSettings(rawSettings, true), { recipes } = current.current
    if (!name) return { error: 'Use a recipe name of 1–40 characters.' }
    if (!settings) return { error: 'Fix the output settings before saving a recipe.' }
    if (recipes.some(r => sameName(r.name, name))) return { error: 'A recipe already uses this name.' }
    if (recipes.length >= MAX_RECIPES) return { error: 'Delete a recipe before saving another.' }
    store([...recipes, { name, settings }])
    return { name }
  }
  function remove(name: string) {
    const { recipes } = current.current
    const next = recipes.filter(recipe => recipe.name !== name)
    if (next.length !== recipes.length) store(next)
    return next[0]?.name ?? ''
  }
  return { ...view, save, remove }
}
