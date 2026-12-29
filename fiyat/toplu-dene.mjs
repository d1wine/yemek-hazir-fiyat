// Birden çok kuralı tek süreçte, sırayla dener ve kısa özet yazar (servisi yormamak için tek istemci, önbellekli).
// Kullanım: node fiyat/toplu-dene.mjs [sehir-id] --denenmemis | id1,id2,...
import { createClient, CHAINS } from './kaynak.mjs'
import { CITIES, searchIngredient } from './topla.mjs'
import { compileRule, pickOffers, round } from './eslestir.mjs'
import { loadIngredients, loadRules } from './dosya.mjs'

const args = process.argv.slice(2)
const city = CITIES.find((c) => args.includes(c.id)) ?? CITIES[0]
const rules = loadRules()
const ings = loadIngredients()
const list = args.includes('--denenmemis')
  ? Object.values(rules).filter((r) => r.untested).map((r) => r.id)
  : (args.find((a) => a.includes(',') || rules[a]) ?? '').split(',').filter(Boolean)
const client = createClient()
const near = await client.nearest(city.lat, city.lon, 5)
const depots = near.map((x) => x.id)
console.log(`${city.name} · ${list.length} kural`)
for (const id of list) {
  const ing = ings.find((i) => i.id === id)
  const rule = rules[id]
  if (!ing || !rule) {
    console.log(`\n## ${id}: malzeme ya da kural yok`)
    continue
  }
  const products = await searchIngredient(client, city, depots, compileRule(rule))
  const r = pickOffers(products, ing, rule, CHAINS)
  const k = ing.unit === 'adet' ? 1 : 1000
  const per = ing.unit === 'adet' ? 'adet' : ing.unit === 'g' ? 'kg' : 'L'
  console.log(`\n## ${id} (${ing.pack} ${ing.unit}) · ${products.length} ürün, ${r.candidates} aday`)
  for (const [ch, o] of Object.entries(r.chains))
    console.log(`  ${ch.padEnd(12)} ${round(o.unitPrice * k)} TL/${per} ← ${o.product} ${o.shelfPrice} TL${o.discount ? ' (ind.)' : ''}`)
  const rej = r.rejected.filter((x) => !/yasak|eksik|kategori/.test(x.reason)).slice(0, 4)
  for (const x of rej) console.log(`    ✗ ${x.title} — ${x.reason}`)
}
console.log(`\n${client.requests} istek`)
