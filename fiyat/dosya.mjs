// Node tarafı: kuralları ve malzemeleri diskten okur.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const OUT = path.join(ROOT, 'data', 'prices-live.json')

export function loadIngredients() {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'ingredients.json'), 'utf8'))
}

/** fiyat/kurallar/*.json dosyalarını birleştirir; aynı malzeme iki kez yazılmışsa durur. */
export function loadRules() {
  const dir = path.join(ROOT, 'fiyat', 'kurallar')
  const rules = {}
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const list = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))
    for (const r of list) {
      if (rules[r.id]) throw new Error(`${r.id} iki kez tanımlı (${f})`)
      if (!Array.isArray(r.q) || !r.q.length) throw new Error(`${r.id}: q boş (${f})`)
      rules[r.id] = r
    }
  }
  return rules
}
