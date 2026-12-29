# Güncel fiyat sistemi

## Kaynak

Market Fiyatı (marketfiyati.org.tr, TÜBİTAK BİLGEM). BİM, A101, ŞOK, Migros, CarrefourSA, Tarım Kredi ve Hakmar fiyatlarını şube şube ve her gün bildirir; indirimli fiyat da gelir. ŞOK 27 Aralık 2026'da fiyat göndermiyordu, 29 Aralık'taki denemede fiyatları gelmeye başladı. File, Macrocenter, pazar ve mahalle marketi için diğer zincirlerin ortancası kullanılır.

Kullanım koşulları veriyi yazılı izin olmadan kullanmayı yasaklıyor. İzin yazısı taslağı: `magaza/izin-yazilari.md`. Kullanıcı 27 Aralık 2026'da izin beklemeden kullanmaya karar verdi; mağazada yayından önce bu izin yeniden ele alınmalı.

## Akış

1. `fiyat/kurallar/*.json`: her malzeme için hangi ürünün sayılacağı (arama sözcüğü, kategori, yasak sözcükler, paket boyu aralığı, tartılı mı). Biçim `fiyat/eslestir.mjs` başında.
2. `npm run fiyat:cek`: 9 şehirde en yakın şubeleri bulur, her malzemeyi arar, her zincir için kurala uyan en ucuz birim fiyatlı ürünü seçer.
   - Tartıyla satılan ürün ("Domates Kg") bizim paketimize bölünür, çünkü raf etiketi kilo fiyatıdır. Aynı kuraldaki ürün zincirde paketli satılıyorsa ("Dana Kıyma 400 Gr") gerçek paket ve gerçek fiyat kalır: müşteri kasada onu öder.
3. Türkiye geneli fiyat: şehirlerin ortanca birim fiyatına en yakın **gerçek** teklif (uydurma ortalama değil).
4. Denetim (`fiyat/denetim.mjs`): kapsam, zincirler arası ve şehirler arası tutarlılık, önceki güne göre sıçrama, fiyat tarihi. Ciddi sorun varsa uygulama dosyası değişmez.
5. Çıktı: `data/prices-live.json` (uygulamaya girer), `fiyat/RAPOR.md` (okunur rapor), `fiyat/arsiv/GÜN.json` (ayrıntı, depoya girmez).

## Uygulamada fiyat sırası

1. Kullanıcının raftan girdiği fiyat ("kayıtlı")
2. O marketin güncel fiyatı (ürün adı altında yazar, indirimdeyse "indirimde"). Migros ve CarrefourSA'daki indirimlerin bir kısmı kart ya da üyelik şartlı olduğu ve kaynak bunu ayırt etmediği için bu iki markette tutar indirimsiz raf fiyatından hesaplanır; indirim yalnız bilgi olarak yazar.
3. Markette veri yoksa diğer zincirlerin ortanca güncel fiyatı (≈ ile gösterilir)
4. Hiç veri yoksa eski örnek fiyat

Kullanıcı Liste › Fiyatlar'dan şehir seçebilir; seçmezse Türkiye geneli.

## Komutlar

- `npm run fiyat:cek` bütün şehirler, yaklaşık 90 dakika
- `npm run fiyat:cek -- --sehir izmir` tek şehir (uygulama dosyasına yazmaz, rapor yazar)
- `npm run fiyat:dene -- domates ankara` tek kuralı dener, seçilen ve elenen ürünleri gösterir
- `node fiyat/toplu-dene.mjs ankara id1,id2` birkaç kuralı tek seferde dener; `--denenmemis` yalnız "untested" işaretlileri

Yeni malzeme eklenince kuralı da yazılmalı: kuralı olmayan malzeme örnek fiyatla kalır ve `fiyat:cek` başta listeler. Kural yazıldıktan sonra seçilen ürünler bir kez gözle okunmalı (29 Aralık'ta bağımsız okuma 608 seçimde dondurulmuş pizza, kaplamalı çerez gibi yanlışlar buldu).

## Servise saygı

İstekler tek tek ve en az 2 saniye arayla gider, aynı arama bir çekimde tekrarlanmaz, bağlantı üç kez üst üste koparsa çekim durur. Paralel çekim yapma: 27 Aralık'ta dört paralel deneme servisin bağlantımızı kesmesine yol açtı.

## Her gün kendiliğinden

Günlük çekim ayrı, herkese açık bir depoda çalışır: **github.com/d1wine/yemek-hazir-fiyat**. Uygulama deposu gizli olduğu için orada GitHub'ın ücretsiz dakikası günlük 90 dakikalık çekime yetmezdi; açık depoda sınırsız.

1. Her gün 12:30'da (Türkiye) görev başlar. Önce bu depodan `fiyat/` kodunu, kuralları ve `data/ingredients.json`'u alır (salt okunur anahtar, açık depodaki `APP_DEPO_ANAHTARI` sırrı). Yani kuralı burada değiştirip `main`'e göndermek yeter, öbür depoya elle bir şey taşınmaz.
2. Çeker, denetler; sorun yoksa `data/prices-live.json`'u açık depoya yazar. Ciddi sorun varsa dosya değişmez, iş kırmızı biter ve GitHub hesap sahibine e-posta gider.
3. Uygulama dosyayı `https://raw.githubusercontent.com/d1wine/yemek-hazir-fiyat/main/data/prices-live.json` adresinden okur (`PRICE_FEED_URL`, `src/data/livePrices.ts`): açılışta en çok altı saatte bir bakar. Elindeki fiyat 36 saatten eskiyse yenisini hemen kullanır, değilse bir sonraki açılışta (alışveriş sırasında tutarlar boşuna oynamasın diye).
4. Bu depodaki `data/prices-live.json` yalnız derlemeye giren ilk kopyadır; telefon ilk açılışta yenisini indirir.

Elle çalıştırmak: açık depoda Actions › Güncel fiyatlar › Run workflow. "Yalnız kısa bağlantı denemesi" işaretlenirse 3 malzemeyle bağlantıyı dener, dosyayı değiştirmez.

Açık depoya görev dosyası (`.github/workflows/fiyat.yml`) yalnız GitHub'ın web düzenleyicisinden değiştirilebilir: bilgisayardaki GitHub erişiminin "workflow" yetkisi yok.
