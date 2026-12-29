# Güncel fiyat sistemi

## Kaynak

Market Fiyatı (marketfiyati.org.tr, TÜBİTAK BİLGEM). BİM, A101, ŞOK, Migros, CarrefourSA, Tarım Kredi ve Hakmar fiyatlarını şube şube ve her gün bildirir; indirimli fiyat da gelir. ŞOK şube listesinde görünür ama fiyat göndermiyor (27 Aralık 2026: ŞOK şubeleriyle arama boş döner). ŞOK, File, Macrocenter, pazar ve mahalle marketi için diğer zincirlerin ortancası kullanılır.

Kullanım koşulları veriyi yazılı izin olmadan kullanmayı yasaklıyor. İzin yazısı taslağı: `magaza/izin-yazilari.md`. Kullanıcı 27 Aralık 2026'da izin beklemeden kullanmaya karar verdi; mağazada yayından önce bu izin yeniden ele alınmalı.

## Akış

1. `fiyat/kurallar/*.json`: her malzeme için hangi ürünün sayılacağı (arama sözcüğü, kategori, yasak sözcükler, paket boyu aralığı, tartılı mı). Biçim `fiyat/eslestir.mjs` başında.
2. `npm run fiyat:cek`: 8 şehirde en yakın şubeleri bulur, her malzemeyi arar, her zincir için kurala uyan en ucuz birim fiyatlı ürünü seçer.
3. Türkiye geneli fiyat: şehirlerin ortanca birim fiyatına en yakın **gerçek** teklif (uydurma ortalama değil).
4. Denetim (`fiyat/denetim.mjs`): kapsam, zincirler arası ve şehirler arası tutarlılık, önceki güne göre sıçrama, fiyat tarihi. Ciddi sorun varsa uygulama dosyası değişmez.
5. Çıktı: `data/prices-live.json` (uygulamaya girer), `fiyat/RAPOR.md` (okunur rapor), `fiyat/arsiv/GÜN.json` (ayrıntı, depoya girmez).

## Uygulamada fiyat sırası

1. Kullanıcının raftan girdiği fiyat ("kayıtlı")
2. O marketin güncel fiyatı (ürün adı altında yazar, indirimdeyse "indirimde")
3. Markette veri yoksa diğer zincirlerin ortanca güncel fiyatı (≈ ile gösterilir)
4. Hiç veri yoksa eski örnek fiyat

Kullanıcı Liste › Fiyatlar'dan şehir seçebilir; seçmezse Türkiye geneli.

## Komutlar

- `npm run fiyat:cek` bütün şehirler, yaklaşık 45 dakika
- `npm run fiyat:cek -- --sehir izmir` tek şehir (uygulama dosyasına yazmaz, rapor yazar)
- `npm run fiyat:dene -- domates ankara` tek kuralı dener, seçilen ve elenen ürünleri gösterir
- `node fiyat/toplu-dene.mjs ankara id1,id2` birkaç kuralı tek seferde dener; `--denenmemis` yalnız "untested" işaretlileri

Yeni malzeme eklenince kuralı da yazılmalı: kuralı olmayan malzeme örnek fiyatla kalır ve `fiyat:cek` başta listeler.

## Servise saygı

İstekler tek tek ve en az 2 saniye arayla gider, aynı arama bir çekimde tekrarlanmaz, bağlantı üç kez üst üste koparsa çekim durur. Paralel çekim yapma: 27 Aralık'ta dört paralel deneme servisin bağlantımızı kesmesine yol açtı.

## Her gün kendiliğinden

`.github/workflows/fiyat.yml` her gün 12:30'da (Türkiye) çekip `data/prices-live.json`'u depoya yazar; böylece her yeni derleme güncel fiyatla çıkar. Telefondaki uygulamanın derleme beklemeden yenilenmesi için dosyanın herkese açık bir adreste yayımlanması ve `src/data/livePrices.ts` içindeki `PRICE_FEED_URL`'in doldurulması gerekir (henüz yapılmadı).
