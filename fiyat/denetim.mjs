// Doğruluk denetimi ve uygulama dosyası.
// Çekilen fiyatlar uygulamaya girmeden önce burada sınanır: kapsam, zincirler arası ve şehirler arası tutarlılık,
// bir önceki çekime göre ani sıçrama, fiyat tarihinin tazeliği.
import fs from 'node:fs'
import { OUT } from './dosya.mjs'
import { round } from './eslestir.mjs'

const per = (unit) => (unit === 'adet' ? { k: 1, label: 'adet' } : unit === 'g' ? { k: 1000, label: 'kg' } : { k: 1000, label: 'L' })
const money = (n) => `${n.toFixed(2).replace('.', ',')} TL`

function previousApp() {
  try {
    return JSON.parse(fs.readFileSync(OUT, 'utf8'))
  } catch {
    return null
  }
}

export function audit(full, ingredients, rules) {
  const warnings = []
  const blocking = []
  const rows = []
  const prev = previousApp()
  let pairs = 0
  let filled = 0
  let jumps = 0
  let compared = 0
  const now = Date.parse(full.fetchedAt)
  for (const ing of ingredients) {
    if (!rules[ing.id]) continue
    const chains = full.national[ing.id] ?? {}
    const list = Object.entries(chains)
    pairs += full.chains.length
    filled += list.length
    const units = list.map(([, o]) => o.unitPrice)
    const row = { id: ing.id, name: ing.name, unit: ing.unit, chains: list.length, min: Math.min(...units), max: Math.max(...units), flags: [] }
    if (!list.length) row.flags.push('hiçbir zincirde bulunamadı (örnek fiyat kullanılır)')
    else if (list.length < 3) row.flags.push(`yalnız ${list.length} zincirde`)
    if (list.length >= 2 && row.max / row.min > 2.5) row.flags.push(`zincirler arası fark ${round(row.max / row.min, 1)} kat`)
    for (const [chain, o] of list) {
      if (o.spread > 2) row.flags.push(`${chain}: şehirler arası fark ${o.spread} kat`)
      if (o.date && now - Date.parse(o.date) > 3 * 864e5) row.flags.push(`${chain}: fiyat tarihi eski (${o.date.slice(0, 10)})`)
      const old = prev?.national?.[ing.id]?.[chain]
      if (old) {
        compared++
        const before = old[0] / old[1]
        const after = o.price / o.pack
        const change = after / before
        if (change > 1.4 || change < 1 / 1.4) {
          jumps++
          row.flags.push(`${chain}: önceki çekime göre ${change > 1 ? '+' : ''}${Math.round((change - 1) * 100)}%`)
        }
      }
    }
    if (row.flags.length) warnings.push(`${ing.id}: ${row.flags.join('; ')}`)
    rows.push(row)
  }
  const coverage = pairs ? (100 * filled) / pairs : 0
  const withAny = rows.filter((r) => r.chains > 0).length
  if (rows.length && withAny / rows.length < 0.8) blocking.push(`malzemelerin yalnız ${withAny}/${rows.length} tanesinde fiyat var (servis değişmiş olabilir)`)
  if (compared >= 50 && jumps / compared > 0.3) blocking.push(`fiyatların %${Math.round((100 * jumps) / compared)} kadarı bir günde %40'tan fazla oynadı (birim ya da servis değişmiş olabilir)`)
  return { rows, warnings, blocking, coverage }
}

export function auditText(report, full, ingredients) {
  const byId = new Map(ingredients.map((i) => [i.id, i]))
  const lines = [
    '# Fiyat raporu',
    '',
    `Çekim: ${full.fetchedAt} · Kaynak: ${full.source} · Şehirler: ${Object.values(full.cities).map((c) => c.name).join(', ')}`,
    '',
    `Kapsam: malzeme-zincir çiftlerinin %${report.coverage.toFixed(0)} kadarında güncel fiyat var.`,
    report.blocking.length ? `\n**Durduran sorunlar:**\n${report.blocking.map((b) => `- ${b}`).join('\n')}` : 'Durduran sorun yok.',
    '',
    '## Uyarılar',
    '',
    ...(report.warnings.length ? report.warnings.map((w) => `- ${w}`) : ['Yok.']),
    '',
    '## Türkiye geneli (şehirlerin ortancası)',
    '',
    `| Malzeme | ${full.chains.join(' | ')} |`,
    `|---|${full.chains.map(() => '---').join('|')}|`,
  ]
  for (const [id, chains] of Object.entries(full.national)) {
    const ing = byId.get(id)
    if (!ing) continue
    const { k, label } = per(ing.unit)
    const cells = full.chains.map((c) => {
      const o = chains[c]
      return o ? `${money(o.unitPrice * k)}/${label}${o.discount ? ' (ind.)' : ''}` : '–'
    })
    lines.push(`| ${ing.name} | ${cells.join(' | ')} |`)
  }
  lines.push('', '## Seçilen ürünler (Türkiye geneli)', '')
  for (const [id, chains] of Object.entries(full.national)) {
    const ing = byId.get(id)
    if (!ing) continue
    lines.push(`- **${ing.name}**: ${Object.entries(chains).map(([c, o]) => `${c} ${o.product} ${money(o.shelfPrice)}`).join(' · ')}`)
  }
  return lines.join('\n') + '\n'
}

/**
 * Uygulamaya giden sıkıştırılmış dosya. Ürün adları bir kez yazılır, şehirler sıra numarasıyla gösterir.
 * national[id][chain] = [fiyat, paket, indirimli 0/1, indirimsiz fiyat (aynı paket), ürün no, tarih "2026-12-27"]
 * cities[sehir].items[id][chain] = [fiyat, paket, indirimli 0/1, indirimsiz fiyat, ürün no]
 */
/** İndirimsiz fiyat, uygulamadaki paket ölçeğinde (tartılı üründe raf fiyatı 1 kg içindir, paket 500 g olabilir). */
const regularForPack = (o) => (o.discount && o.shelfPrice > 0 ? round((o.price * o.regular) / o.shelfPrice) : o.price)

export function compactForApp(full, ingredients) {
  const ids = new Set(ingredients.map((i) => i.id))
  const products = []
  const index = new Map()
  const pid = (name) => {
    if (!index.has(name)) {
      index.set(name, products.length)
      products.push(name)
    }
    return index.get(name)
  }
  const national = {}
  for (const [id, chains] of Object.entries(full.national)) {
    if (!ids.has(id)) continue
    national[id] = Object.fromEntries(
      Object.entries(chains).map(([c, o]) => [c, [o.price, o.pack, o.discount ? 1 : 0, regularForPack(o), pid(o.product), (o.date ?? full.fetchedAt).slice(0, 10)]]),
    )
  }
  const cities = {}
  for (const [cid, city] of Object.entries(full.cities)) {
    const items = {}
    for (const [id, chains] of Object.entries(city.items)) {
      if (!ids.has(id)) continue
      items[id] = Object.fromEntries(Object.entries(chains).map(([c, o]) => [c, [o.price, o.pack, o.discount ? 1 : 0, regularForPack(o), pid(o.product)]]))
    }
    cities[cid] = { name: city.name, items }
  }
  return { v: 1, source: full.source, fetchedAt: full.fetchedAt, chains: full.chains, products, national, cities }
}
