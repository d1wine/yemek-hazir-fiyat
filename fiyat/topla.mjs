// Bir şehir için bütün malzemelerin fiyatlarını toplar; şehirleri birleştirip uygulamanın okuyacağı dosyayı kurar.
// Node'a bağlı değildir (dosya okuma/yazma yok): Node betiği de bir Worker da bunu çağırabilir.

import { CHAINS, ServiceDown } from './kaynak.mjs'
import { compileRule, indexTimeToIso, pickOffers, round } from './eslestir.mjs'

/** Şehirler: nüfusu büyük ve zincirlerin hepsinin bulunduğu merkezler. lat/lon bir semt merkezidir. */
export const CITIES = [
  { id: 'istanbul-anadolu', name: 'İstanbul Anadolu', lat: 40.99, lon: 29.03 },
  { id: 'istanbul-avrupa', name: 'İstanbul Avrupa', lat: 41.039, lon: 28.856 },
  { id: 'ankara', name: 'Ankara', lat: 39.918, lon: 32.854 },
  { id: 'izmir', name: 'İzmir', lat: 38.4237, lon: 27.1428 },
  { id: 'bursa', name: 'Bursa', lat: 40.195, lon: 29.06 },
  { id: 'antalya', name: 'Antalya', lat: 36.8969, lon: 30.7133 },
  { id: 'adana', name: 'Adana', lat: 37.0, lon: 35.3213 },
  { id: 'gaziantep', name: 'Gaziantep', lat: 37.0662, lon: 37.3833 },
  { id: 'samsun', name: 'Samsun', lat: 41.2867, lon: 36.33 },
]
// Not: BİM, A101 ve ŞOK çoğu üründe ülke genelinde aynı fiyatı verir; şehir sayısı servisi yormamak için 8'de tutuldu.
// Konya, Trabzon, Diyarbakır gibi şehirler gerekirse eklenir (her şehir günde ~170 istek).

/** Bir malzemenin bir şehirdeki adayları (kuralın bütün aramaları, tekrarsız). */
export async function searchIngredient(client, city, depots, rule) {
  const seen = new Map()
  const filters = {}
  if (rule.sub?.length) filters.sub_category = rule.sub
  else if (rule.main?.length) filters.main_category = rule.main
  for (const q of rule.q) {
    const { products } = await client.search({ keywords: q, lat: city.lat, lon: city.lon, depots, filters, maxPages: rule.pages ?? 3 })
    for (const p of products) if (!seen.has(p.id)) seen.set(p.id, p)
  }
  return [...seen.values()]
}

export async function collectCity(client, city, ingredients, rules, log = () => {}) {
  const near = await client.nearest(city.lat, city.lon, 5)
  const depots = near.map((x) => x.id)
  const chainsPresent = [...new Set(near.map((x) => CHAINS[x.marketName]).filter(Boolean))]
  const items = {}
  for (const ing of ingredients) {
    const raw = rules[ing.id]
    if (!raw) continue
    const rule = compileRule(raw)
    try {
      const products = await searchIngredient(client, city, depots, rule)
      const r = pickOffers(products, ing, rule, CHAINS)
      items[ing.id] = r.chains
      log(`  ${ing.id.padEnd(22)} ${Object.keys(r.chains).length} zincir, ${r.candidates} aday`)
    } catch (e) {
      if (e instanceof ServiceDown) throw e
      log(`  ${ing.id}: HATA ${e.message}`)
      items[ing.id] = {}
    }
  }
  return { city: city.id, name: city.name, chainsPresent, depots: near.length, items }
}

function median(xs) {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * Şehir sonuçlarını uygulama dosyasına çevirir.
 * national: her zincir ve malzeme için şehirlerin ortanca birim fiyatına en yakın gerçek teklif (uydurma ortalama değil).
 */
export function buildPriceFile(cityResults, ingredients, { fetchedAt = new Date().toISOString() } = {}) {
  const ingIds = ingredients.map((i) => i.id)
  const slim = (o, cityId) => ({
    price: o.price,
    pack: o.pack,
    product: o.product,
    shelfPrice: o.shelfPrice,
    size: o.size,
    regular: o.regular,
    discount: o.discount,
    ...(o.promo ? { promo: o.promo } : {}),
    unitPrice: o.unitPrice,
    depot: o.depotName,
    date: indexTimeToIso(o.indexTime),
    ...(cityId ? { city: cityId } : {}),
  })
  const national = {}
  for (const id of ingIds) {
    const perChain = {}
    for (const c of cityResults) {
      for (const [chain, offer] of Object.entries(c.items[id] ?? {})) (perChain[chain] ??= []).push({ offer, city: c.city })
    }
    for (const [chain, list] of Object.entries(perChain)) {
      const med = median(list.map((x) => x.offer.unitPrice))
      list.sort((a, b) => Math.abs(a.offer.unitPrice - med) - Math.abs(b.offer.unitPrice - med))
      const pick = list[0]
      const units = list.map((x) => x.offer.unitPrice)
      ;(national[id] ??= {})[chain] = {
        ...slim(pick.offer, pick.city),
        cities: list.length,
        spread: round(Math.max(...units) / Math.min(...units), 3),
      }
    }
  }
  const cities = {}
  for (const c of cityResults) {
    const items = {}
    for (const id of ingIds) {
      const chains = c.items[id]
      if (chains && Object.keys(chains).length) items[id] = Object.fromEntries(Object.entries(chains).map(([k, o]) => [k, slim(o)]))
    }
    cities[c.city] = { name: c.name, chains: c.chainsPresent, items }
  }
  return {
    version: 1,
    source: 'Market Fiyatı (TÜBİTAK BİLGEM) · marketfiyati.org.tr',
    fetchedAt,
    chains: Object.values(CHAINS),
    national,
    cities,
  }
}
