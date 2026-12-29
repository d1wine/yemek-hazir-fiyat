// Bütün şehirlerde bütün malzemelerin güncel fiyatlarını çeker, denetler ve uygulamanın dosyasını yazar.
// Kullanım: npm run fiyat:cek                 (bütün şehirler)
//           npm run fiyat:cek -- --sehir izmir,ankara
//           npm run fiyat:cek -- --malzeme domates,sut   (yalnız bunlar; uygulama dosyasına yazılmaz)
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from './kaynak.mjs'
import { CITIES, buildPriceFile, collectCity } from './topla.mjs'
import { compactForApp, audit, auditText } from './denetim.mjs'
import { ROOT, OUT, loadIngredients, loadRules } from './dosya.mjs'

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : null
}
const cityIds = opt('sehir')?.split(',')
const onlyIds = opt('malzeme')?.split(',')

const allIngredients = loadIngredients()
const rules = loadRules()
const ingredients = onlyIds ? allIngredients.filter((i) => onlyIds.includes(i.id)) : allIngredients
const cities = cityIds ? CITIES.filter((c) => cityIds.includes(c.id)) : CITIES
const missing = allIngredients.filter((i) => !rules[i.id]).map((i) => i.id)
if (missing.length) console.log(`Kuralı olmayan ${missing.length} malzeme atlanacak: ${missing.join(', ')}`)

const client = createClient({ log: console.log })
const started = Date.now()
const results = []
for (const city of cities) {
  console.log(`\n${city.name}`)
  try {
    results.push(await collectCity(client, city, ingredients, rules, () => {}))
  } catch (e) {
    console.log(`\nDURDU: ${e.message}. Uygulama dosyası değişmedi; servisi zorlamamak için bir süre sonra yeniden dene.`)
    process.exit(2)
  }
  const r = results.at(-1)
  const hit = Object.values(r.items).filter((x) => Object.keys(x).length).length
  console.log(`  ${r.depots} şube, ${hit}/${ingredients.length} malzemede fiyat · toplam ${client.requests} istek, ${Math.round((Date.now() - started) / 1000)} sn`)
}

const full = buildPriceFile(results, ingredients)
const report = audit(full, ingredients, rules)
const arsiv = path.join(ROOT, 'fiyat', 'arsiv')
fs.mkdirSync(arsiv, { recursive: true })
const day = full.fetchedAt.slice(0, 10)
fs.writeFileSync(path.join(arsiv, `${day}.json`), JSON.stringify(full))
fs.writeFileSync(path.join(ROOT, 'fiyat', 'RAPOR.md'), auditText(report, full, ingredients))

if (onlyIds || cityIds) {
  console.log(`\nKısmi çekim: uygulama dosyası değişmedi. Ayrıntı: fiyat/arsiv/${day}.json, rapor: fiyat/RAPOR.md`)
} else if (report.blocking.length) {
  console.log(`\nDURDU: ${report.blocking.length} ciddi sorun var, uygulama dosyası eski haliyle kaldı. fiyat/RAPOR.md'ye bak.`)
  for (const b of report.blocking) console.log(`  ✗ ${b}`)
  process.exitCode = 1
} else {
  fs.writeFileSync(OUT, JSON.stringify(compactForApp(full, ingredients)))
  console.log(`\nYazıldı: data/prices-live.json (${Math.round(fs.statSync(OUT).size / 1024)} KB). Rapor: fiyat/RAPOR.md`)
}
console.log(`Kapsam: ${report.coverage.toFixed(0)}% malzeme-zincir çifti · ${report.warnings.length} uyarı · ${client.requests} istek · ${Math.round((Date.now() - started) / 60000)} dk`)
