// Tek bir malzemenin kuralını bir şehirde dener; adayları, elenenleri ve seçilenleri gösterir.
// Kullanım: node fiyat/dene.mjs <malzeme-id> [sehir-id] [--hepsi]
//           node fiyat/dene.mjs --kural '{"id":"domates","q":["domates"],...}' [sehir-id]
import { createClient, CHAINS } from './kaynak.mjs'
import { CITIES, searchIngredient } from './topla.mjs'
import { compileRule, pickOffers, parseSize, sizeIn, round } from './eslestir.mjs'
import { loadIngredients, loadRules } from './dosya.mjs'

const args = process.argv.slice(2)
const showAll = args.includes('--hepsi')
const pos = args.filter((a) => !a.startsWith('--'))
let rule
const ki = args.indexOf('--kural')
if (ki >= 0) rule = JSON.parse(args[ki + 1])
const id = rule?.id ?? pos[0]
const cityId = (rule ? pos.filter((p) => p !== args[ki + 1])[0] : pos[1]) ?? 'istanbul-anadolu'
const ing = loadIngredients().find((i) => i.id === id)
if (!ing) throw new Error(`malzeme yok: ${id}`)
rule ??= loadRules()[id]
if (!rule) throw new Error(`kural yok: ${id}`)
const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0]
const client = createClient()
const near = await client.nearest(city.lat, city.lon, 5)
const products = await searchIngredient(client, city, near.map((x) => x.id), compileRule(rule))
const r = pickOffers(products, ing, rule, CHAINS)
console.log(`${ing.name} (${ing.pack} ${ing.unit}, örnek ${ing.price} TL) · ${city.name} · ${products.length} ürün, ${r.candidates} aday, ortanca birim ${round(r.median, 4)}`)
console.log('\nSEÇİLEN:')
for (const [ch, o] of Object.entries(r.chains)) {
  const per = ing.unit === 'adet' ? 'adet' : ing.unit === 'g' ? 'kg' : 'L'
  const k = ing.unit === 'adet' ? 1 : 1000
  console.log(`  ${ch.padEnd(12)} ${String(o.price).padStart(8)} TL / ${o.pack} ${ing.unit}  ← ${o.product} (${o.shelfPrice} TL${o.discount ? `, indirimli, normali ${o.regular}` : ''})  = ${round(o.unitPrice * k)} TL/${per}  [${o.options} seçenek]`)
}
const kept = new Set()
console.log('\nUYGUN ADAYLAR:')
for (const p of products) {
  const sz = sizeIn(ing.unit, parseSize(p), rule)
  if (r.rejected.some((x) => x.title === p.title)) continue
  kept.add(p.title)
  console.log(`  ✓ ${p.title} | ${p.refinedVolumeOrWeight ?? '-'} → ${sz == null ? '?' : round(sz)} ${ing.unit} | ${p.productDepotInfoList.map((d) => `${d.marketAdi}:${d.price}`).join(' ')}`)
}
console.log(`\nELENENLER (${r.rejected.length})${showAll ? '' : ' — ilk 25, hepsi için --hepsi'}:`)
for (const x of showAll ? r.rejected : r.rejected.slice(0, 25)) console.log(`  ✗ ${x.title} — ${x.reason}`)
