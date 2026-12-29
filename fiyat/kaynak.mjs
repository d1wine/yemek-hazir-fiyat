// Market Fiyatı (TÜBİTAK BİLGEM) servisine istemci.
// Kibar çalışır: kendini açıkça tanıtır, istekler arasında en az 2 saniye bekler, aynı aramayı bir çekimde iki kez yapmaz.
// 27 Aralık 2026'da paralel denemeler yüzünden servis bağlantımızı kesti: o yüzden asla paralel istek atılmaz,
// bağlantı arka arkaya koparsa çekim kendini durdurur (servisi zorlamamak için).
// Bu dosya hem Node'da hem bir Cloudflare Worker'da çalışabilsin diye yalnız fetch kullanır.

export const API = 'https://api.marketfiyati.org.tr/api'
export const USER_AGENT = 'YemekHazirPriceBot/1.0'

/** Uygulamadaki market kimliği ← Market Fiyatı zincir adı */
export const CHAINS = {
  bim: 'bim',
  a101: 'a101',
  sok: 'sok',
  migros: 'migros',
  carrefour: 'carrefoursa',
  tarim_kredi: 'tarim-kredi',
  hakmar: 'hakmar',
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export class ServiceDown extends Error {}

export function createClient({ fetchImpl = globalThis.fetch, gapMs = 2000, retries = 2, maxStrikes = 3, log = () => {} } = {}) {
  let last = 0
  let count = 0
  let strikes = 0
  const cache = new Map()
  async function post(path, body) {
    const key = path + JSON.stringify(body)
    if (cache.has(key)) return cache.get(key)
    const value = await send(path, body)
    cache.set(key, value)
    return value
  }
  async function send(path, body) {
    if (strikes >= maxStrikes) throw new ServiceDown('servis yanıt vermiyor, çekim durduruldu')
    for (let attempt = 0; ; attempt++) {
      const wait = last + gapMs - Date.now()
      if (wait > 0) await sleep(wait)
      last = Date.now()
      count++
      try {
        const r = await fetchImpl(`${API}/${path}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT, accept: 'application/json' },
          body: JSON.stringify(body),
        })
        if (r.ok) {
          const json = await r.json()
          strikes = 0
          return json
        }
        if (r.status >= 400 && r.status < 500 && r.status !== 429) {
          const text = await r.text().catch(() => '')
          throw Object.assign(new Error(`HTTP ${r.status} ${path}: ${text.slice(0, 200)}`), { fatal: true })
        }
        throw new Error(`HTTP ${r.status} ${path}`)
      } catch (e) {
        if (e.fatal) throw e
        if (attempt >= retries) {
          strikes++
          if (strikes >= maxStrikes) throw new ServiceDown(`servis ${strikes} kez üst üste yanıt vermedi, çekim durduruldu: ${e.message}`)
          throw e
        }
        log(`  tekrar deneniyor (${attempt + 1}): ${e.message}`)
        await sleep(15000 * (attempt + 1))
      }
    }
  }

  return {
    get requests() {
      return count
    },
    /** Konuma en yakın şubeler (zincir başına en çok 10). */
    async nearest(lat, lon, distanceKm = 5) {
      const list = await post('v2/nearest', { latitude: lat, longitude: lon, distance: distanceKm })
      return Array.isArray(list) ? list : []
    },
    /**
     * Ürün arama. Her ürün için şube listesinde her zincirin seçili şubeler içindeki en uygun şubesi gelir.
     * filters: { sub_category, main_category, menu_category, brand, market_names }
     */
    async search({ keywords, lat, lon, distanceKm = 5, depots, filters = {}, maxPages = 4 }) {
      const out = []
      let found = 0
      for (let page = 0; page < maxPages; page++) {
        const r = await post('v2/search', {
          keywords,
          pages: page,
          size: 25,
          latitude: lat,
          longitude: lon,
          distance: distanceKm,
          depots,
          ...filters,
        })
        found = r?.numberOfFound ?? 0
        const content = r?.content ?? []
        out.push(...content)
        if (content.length < 25 || out.length >= found) break
      }
      return { found, products: out }
    },
  }
}
