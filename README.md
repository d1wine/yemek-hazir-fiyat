# YEMEK HAZIR günlük market fiyatları

YEMEK HAZIR uygulamasının alışveriş listesinde gösterdiği güncel fiyatlar. Her gün Türkiye saatiyle 12:30'da
[Market Fiyatı](https://marketfiyati.org.tr) (TÜBİTAK BİLGEM) servisinden çekilir, denetlenir ve
`data/prices-live.json` dosyasına yazılır.

- Nasıl çalıştığı: [`fiyat/NASIL.md`](fiyat/NASIL.md)
- Son çekimin denetim raporu: [`fiyat/RAPOR.md`](fiyat/RAPOR.md)

Kod ve kurallar uygulamanın deposundan buraya kopyalanır; değişiklik orada yapılır.
Servise yük bindirmemek için istekler tek tek, aralarında en az 2 saniye beklenerek gönderilir.
