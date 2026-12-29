// Market Fiyatı ürünlerini uygulamadaki malzemelerle eşleştirir. Saf fonksiyonlar, ağ yok.
//
// Kural biçimi (fiyat/kurallar/*.json):
// {
//   "id": "domates",              malzeme kimliği (data/ingredients.json)
//   "q": ["domates"],             arama sözcükleri; birden çoksa sonuçlar birleşir
//   "sub": ["Domates"],           Market Fiyatı alt kategorisi (sunucuda süzülür)
//   "main": ["Sebze"],            ana kategori (sub yoksa)
//   "must": ["\\bdomates\\b"],    ürün adında hepsi geçmeli (düzenli ifade, Türkçe harfler sadeleştirilir)
//   "any": ["kg", "dökme"],       en az biri geçmeli (isteğe bağlı)
//   "not": ["kokteyl", "organik"],adında biri geçerse ürün elenir
//   "size": [500, 2000],          kabul edilen paket boyu, malzemenin biriminde (g, ml ya da adet)
//   "loose": true,                tartıyla satılır: fiyat malzemenin paketine göre hesaplanır
//   "gPerPiece": 120,             adet ↔ gram çevirisi (limon kg ile satılır, maydanoz bağ olarak)
//   "mlAsG": true, "gAsMl": true, ml ile g'yi eşit say (yoğunluk ~1)
//   "yield": 0.6,                 net ağırlığın kullanılan kısmı (konservede süzülmüş ağırlık / net ağırlık)
//   "low": 0.35                   en ucuz aday, tüm adayların ortancasının bu katından ucuzsa şüpheli sayılıp elenir
// }

const FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' }

/** Türkçe küçük harf + Türkçe harfleri sadeleştirme. Veri tutarsız ("Servıs", "Etli̇") olduğu için iki taraf da sadeleşir. */
export function fold(s) {
  return String(s ?? '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, (m) => (m === '̇' ? '' : m))
    .normalize('NFC')
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c])
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

const num = (s) => Number(String(s).replace(',', '.'))

/** Ürünün paket boyu: { g, ml, adet } (bilinmeyen alanlar yok). */
export function parseSize(product) {
  const out = {}
  const unitOf = (n, u) => {
    u = u.toLowerCase()
    if (u === 'kg') out.g ??= n * 1000
    else if (u === 'gr' || u === 'g') out.g ??= n
    else if (u === 'lt' || u === 'l') out.ml ??= n * 1000
    else if (u === 'ml') out.ml ??= n
    else if (u === 'cl') out.ml ??= n * 10
  }
  const refined = String(product.refinedVolumeOrWeight ?? '').trim()
  const rm = refined.match(/^(\d+(?:[.,]\d+)?)\s*(kg|gr|g|lt|l|ml|cl)$/i)
  if (rm) unitOf(num(rm[1]), rm[2])
  const am = refined.match(/^(\d+)\s*(adet)$/i)
  if (am) out.adet = num(am[1])

  const t = fold(product.title)
  // "500 Gr/İnce 350 Gr" gibi iki ürünü bir arada sayan ilan: fiyat tek pakete ait olabilir, okunmaz
  if (/\d\s*(kg|gr|g|lt|l|ml)\b[^/]*\/[^/]*\d\s*(kg|gr|g|lt|l|ml)\b/.test(t)) return { ambiguous: true }
  // 6x200 ml, 4 x 125 gr
  const multi = t.match(/(\d+)\s*x\s*(\d+(?:[.,]\d+)?)\s*(kg|gr|g|lt|l|ml|cl)\b/)
  if (multi && out.g == null && out.ml == null) unitOf(num(multi[1]) * num(multi[2]), multi[3])
  if (out.g == null && out.ml == null) {
    const m = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|gr|g|lt|l|ml|cl)\b/g)].at(-1)
    if (m) unitOf(num(m[1]), m[2])
  }
  // "Domates Kg" gibi sayısız birim: 1 kg demektir
  if (out.g == null && out.ml == null && /\bkg\b/.test(t)) out.g = 1000
  if (out.adet == null) {
    const c =
      t.match(/(\d+)\s*(?:adet|ad\.?)\b/) ||
      t.match(/(\d+)\s*'?\s*(?:li|lu|lık|lik|luk)\b/) ||
      t.match(/\bx\s*(\d+)\b/)
    if (c) out.adet = num(c[1])
    else if (/\b(demet|bag)\b/.test(t)) out.adet = 1
  }
  return out
}

/** Paket boyunu malzemenin birimine çevirir; çevrilemezse null. */
export function sizeIn(unit, size, rule = {}) {
  if (unit === 'g') {
    if (size.g != null) return size.g
    if (size.ml != null && rule.mlAsG) return size.ml
    if (size.adet != null && rule.gPerPiece) return size.adet * rule.gPerPiece
    return null
  }
  if (unit === 'ml') {
    if (size.ml != null) return size.ml
    if (size.g != null && rule.gAsMl) return size.g
    return null
  }
  // adet
  if (size.adet != null && !(rule.gPerPiece && size.g != null && rule.preferWeight)) return size.adet
  if (size.g != null && rule.gPerPiece) return size.g / rule.gPerPiece
  return null
}

/** Düzenli ifadeyi sadeleştirir ama kaçışlara (\d, \D, \b…) dokunmaz. */
const foldPattern = (p) =>
  p.replace(/\\.|[^\\]+/g, (m) => (m[0] === '\\' ? m : m.replace(/\S+/g, (w) => fold(w))))

/**
 * Düz sözcük ("domates", "seker domates") sözcük başından eşleşir: "domates" → "domatesli" de olur, "kokteyldomates" olmaz.
 * Düzenli ifade karakteri içeren kalıp ( \ ^ $ [ ] ( ) | ? * + { } ) olduğu gibi kullanılır.
 */
const compile = (list) =>
  (list ?? []).map((p) => {
    const f = fold(p)
    return /[\\^$[\]()|?*+{}]/.test(p) ? new RegExp(foldPattern(p), 'i') : new RegExp(`(?:^|[^a-z0-9])${f.replace(/[.]/g, '\\.')}`, 'i')
  })

/** Kural derlenir: düzenli ifadeler bir kez kurulur. */
export function compileRule(rule) {
  return { ...rule, _must: compile(rule.must), _any: compile(rule.any), _not: compile(rule.not) }
}

/** Ürün kurala uyuyor mu? { ok, reason, size } */
export function checkProduct(product, ingredient, rule) {
  const t = fold(product.title)
  for (const r of rule._not) if (r.test(t)) return { ok: false, reason: `yasak sözcük: ${r.source}` }
  for (const r of rule._must) if (!r.test(t)) return { ok: false, reason: `eksik sözcük: ${r.source}` }
  if (rule._any.length && !rule._any.some((r) => r.test(t))) return { ok: false, reason: 'gerekli sözcüklerden hiçbiri yok' }
  if (rule.sub?.length) {
    // Sunucu süzdü ama birden çok arama birleşince yine de bakılır
    const cats = (product.categories ?? []).map(fold)
    const subs = rule.sub.map(fold)
    if (product._sub && !subs.includes(fold(product._sub)) && !cats.some((c) => subs.includes(c))) {
      return { ok: false, reason: `kategori dışı: ${product._sub}` }
    }
  }
  if (rule.main?.length && !rule.main.map(fold).includes(fold(product.main_category))) {
    return { ok: false, reason: `ana kategori dışı: ${product.main_category}` }
  }
  const parsed = parseSize(product)
  if (parsed.ambiguous) return { ok: false, reason: 'iki ayrı ağırlık yazıyor' }
  const raw = sizeIn(ingredient.unit, parsed, rule)
  const size = raw == null ? null : raw * (rule.yield ?? 1)
  if (size == null || !(size > 0)) return { ok: false, reason: 'paket boyu okunamadı' }
  if (!rule.loose && rule.size && (size < rule.size[0] || size > rule.size[1])) {
    return { ok: false, reason: `paket boyu aralık dışı: ${round(size)}`, size }
  }
  return { ok: true, size }
}

/**
 * Ürün rafta kiloyla mı (tartıyla) satılıyor? "Domates Kg", "Dana Kıyma 1 Kg" evet; "Kıyma 400 Gr", "Çilek Paket 500 Gr",
 * "Maydanoz 1 Demet", "2 Kg" çuval hayır. Tartıyla satılmayan üründe fiyat bölünmez: müşteri rafta paketin fiyatını öder.
 */
export function soldByWeight(product) {
  const t = fold(product.title)
  if (/\d\s*(gr|g|gram|ml|cl|lt|l)\b/.test(t)) return false
  if (/\b(adet|demet|bag|paket|li|lu)\b|'(li|lu|lı|lü)\b/.test(t)) return false
  const kg = t.match(/(\d+(?:[.,]\d+)?)\s*kg\b/)
  if (kg) return Number(kg[1].replace(',', '.')) === 1
  return /\bkg\b/.test(t) || /^1\s*kg$/i.test(String(product.refinedVolumeOrWeight ?? '').trim())
}

export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d

function median(xs) {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Elinde regular (indirimsiz) fiyat varsa onu, yoksa güncel fiyatı verir. */
function regularOf(d) {
  if (d.discount && d.discountlessPrice > 0) return d.discountlessPrice
  if (d.discount && d.discountRatio > 0 && d.discountRatio < 0.95) return round(d.price / (1 - d.discountRatio))
  return d.price
}

/**
 * Bir şehirdeki arama sonuçlarından her zincir için malzemenin fiyatını seçer.
 * products: Market Fiyatı ürünleri (birden çok aramadan, tekrarsız)
 * Dönen: { chains: { migros: Offer, ... }, candidates, rejected }
 * Offer: { price, pack, product, brand, productId, size, shelfPrice, regular, discount, promo, unitPrice, depotId, depotName, indexTime, options }
 */
export function pickOffers(products, ingredient, rawRule, chainMap) {
  const rule = rawRule._must ? rawRule : compileRule(rawRule)
  const rows = []
  const rejected = []
  for (const p of products) {
    const c = checkProduct(p, ingredient, rule)
    if (!c.ok) {
      rejected.push({ title: p.title, reason: c.reason })
      continue
    }
    for (const d of p.productDepotInfoList ?? []) {
      const chain = chainMap[d.marketAdi]
      if (!chain || !(d.price > 0)) continue
      rows.push({ p, d, chain, size: c.size, unit: d.price / c.size })
    }
  }
  // Şüpheli ucuzluk ölçüsü: her zincirin en ucuz teklifinin ortancası. Bütün satırların ortancası pahalı markalar
  // çoksa gerçek ucuz zinciri (BİM, A101) yanlışlıkla eliyordu.
  const bestPerChain = {}
  for (const r of rows) if (!(r.chain in bestPerChain) || r.unit < bestPerChain[r.chain]) bestPerChain[r.chain] = r.unit
  const med = median(Object.values(bestPerChain))
  const low = rule.low ?? 0.35
  const kept = []
  for (const r of rows) {
    if (r.unit < med * low) rejected.push({ title: r.p.title, reason: `ortancaya göre çok ucuz (${r.chain})` })
    else kept.push(r)
  }
  const byChain = {}
  for (const r of kept) (byChain[r.chain] ??= []).push(r)
  const chains = {}
  for (const [chain, list] of Object.entries(byChain)) {
    list.sort((a, b) => a.unit - b.unit || a.d.price - b.d.price)
    const best = list[0]
    // Tartıyla satılan üründe fiyat bizim paketimize göre hesaplanır (raf etiketi kilo fiyatıdır);
    // paketli üründe gerçek paket ve gerçek fiyat kalır, çünkü müşteri kasada onu öder.
    const weighed = !!rule.loose && soldByWeight(best.p)
    const pack = weighed ? ingredient.pack : round(best.size, 3)
    const price = weighed ? round(best.unit * ingredient.pack) : best.d.price
    chains[chain] = {
      price,
      pack,
      product: best.p.title,
      brand: best.p.brand ?? null,
      productId: best.p.id,
      size: round(best.size, 3),
      shelfPrice: best.d.price,
      regular: regularOf(best.d),
      discount: !!best.d.discount,
      promo: best.d.promotionText ?? null,
      unitPrice: round(best.unit, 5),
      depotId: best.d.depotId,
      depotName: best.d.depotName,
      indexTime: best.d.indexTime ?? null,
      options: list.length,
      weighed,
    }
  }
  return { chains, candidates: rows.length, median: med, rejected }
}

/** "27.12.2026 11:35" → ISO (Türkiye saati, UTC+3) */
export function indexTimeToIso(s) {
  const m = String(s ?? '').match(/^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})/)
  if (!m) return null
  return `${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00+03:00`
}
