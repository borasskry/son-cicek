# ROADMAP — Son Çiçek

Her kilometre taşı küçük, test edilebilir ve oynanabilir bir sürümle biter.
Durum: `[ ]` yapılacak · `[~]` sürüyor · `[x]` bitti

## M1 — Çekirdek döngü
- [x] Vite + Three.js + postprocessing iskeleti, GitHub Pages yapılandırması
- [x] Robot yürür/zıplar/dash, takip kamerası
- [x] Bir çiçek toplanır, bir düşman var (kovalar, vurulabilir)
- [x] Bloom + vignette + grain + ACES

## M2 — Atmosfer (görsel hedef)
- [x] Islak asfalt: prosedürel doku, çatlaklar, su birikintileri, düzlemsel yansıma
- [x] Binalar, pencereler, neon tabelalar (mavi/pembe), turuncu sokak lambaları
- [x] Havada asılı kablolar, ışık konileri, sis, yağmur + damla halkaları
- [x] Işık havuzu (en yakın N ışık gerçek, gerisi emissive + bloom)

## M3 — Karakterler
- [x] Paslı robot: PBR pas dokusu, kocaman parlayan gözler, prosedürel animasyon
- [x] Çiçek modelleri + ışık zerrecikleri, 4 çiçek türü
- [x] 3 zombi robot modeli (Hantal, Çakal, Gözcü)

## M4 — Dövüş ve yapay zekâ
- [x] Yumruk/elektrik kombosu, enerji atışı, kalkan
- [x] Hit-stop, ekran sarsıntısı, kıvılcımlar
- [x] AI: devriye, fark etme, kovalama, saldırı; uzaktan ateş

## M5 — Oyun sistemleri ve arayüz
- [x] HUD: can, enerji, puan, kombo, çiçek sayacı, hedef
- [x] Ölüm, checkpoint, ana menü, duraklatma, ayarlar (kalite, ses, hassasiyet)
- [x] localStorage en yüksek skor (bölüm sonu skor ekranı Bora'nın isteğiyle kaldırıldı, bölümler kesintisiz akıyor)

## M6 — Ses
- [x] Web Audio: yağmur, adımlar, vuruşlar, çiçek, UI, synth müzik (keşif/dövüş katmanı)

## M7 — Bölümler
- [x] Bölüm sistemi + 4 bölüm (Neon Çarşı, Kanal Mahallesi, Pas Fabrikası, Gökdelen Çatıları) + Final (Kalp Ağacı)

## M8 — Hikâye
- [x] Sinematik ara sahneler (kamera + altyazı, sinema bantları, atlanabilir)
- [x] Notlar ve hologram kayıtları

## M9 — Boss
- [x] KOLOS: 3 fazlı boss, final sahnesi, jenerik

## M10 — Girdi
- [x] Gamepad (standart eşleme), mobil dokunmatik kontroller (sanal çubuk + butonlar)

## M11 — Yayın
- [x] GitHub Actions ile Pages dağıtımı (gh-pages dalı), README

## M12 — Grafik turu (referansa yaklaşma)
- [x] G1 Neon/sokak lambası ışıkları + hacimsel sis ve ışık huzmeleri
- [x] G2 Yansıtıcı ıslak asfalt: düzlemsel yansıma, pürüzlülük haritası, su birikintileri, damla halkaları
- [x] G3 Bloom, SSAO, DOF, vinyet, film greni, ACES
- [x] G4 Yağmur sıçraması ve kıvılcım parçacıkları
- [x] G5 Robot/düşman detayı: paslı panel çizgileri, cıvatalar, hasar, ıslak damlalar, parlayan gözler
- [x] Grafik kalitesi: Düşük / Orta / Yüksek / Ultra
- [x] CC0 model kaynakları ağdan erişilemedi → tamamen prosedürel

## M14 — Oynanış derinliği turu
- [x] Düşman YZ 2.0: arama durumu, grup alarmı, saldırı sırası (en fazla 2), saldırı uyarıları, Çakal kaçış/yandan sarma
- [x] Yeni düşman Siper (önden kalkan; aparkat / yere ezme kırar)
- [x] Rüzgâr Çiçeği, çiçek zinciri, güç sinerjileri, yere ezme, atılma yumruğu
- [x] KOLOS: faz geçiş sahneleri, kök dikenleri, ezme/lazer uyarıları, faz destek çiçekleri, faz 3'te Siper çağırma
- [x] MERKEZ hologram kayıtları (Bölüm 3, 4, Final), bölüm içi ara sahne tetikleri, K-1 prototip enkazı
- [x] Ana menüde Arşiv ekranı
- [x] Kalıcı kontrol noktası + Devam Et, bölümü yeniden başlat
- [ ] Sonraki fikirler: Bölüm 4'te Rüzgâr ile ulaşılan isteğe bağlı yüksek rota, Siper için özel ses/animasyon, arşivde hologram seslendirme efekti

## M15 — Erişilebilirlik ve tekrar oynanabilirlik turu
- [x] Mobil/dokunmatik: görünür sanal çubuk, etiketli ZIPLA/VUR/ATIŞ/ATIL, E vurgusu, otomatik açılma + ayar, ara sahne/jenerik dokunuşla geçme
- [x] Mobil hata: dokunmatik katman duraklatma/not ekranlarını kilitliyordu
- [x] Zorluk Kolay/Normal/Zor (hasar, can, düşman/boss canı, kontrol noktası sıklığı ve onarımı, puan çarpanı)
- [x] 10 başarım + menü ekranı + açılma bandı, korumalı localStorage
- [x] Her bölümde gizli alan + gizli çiçek, sonuç ekranında x/y, bölümler listesinde durum
- [x] Uçtan uca oynanış botu (`tools/playthrough.cjs`), tüm bölümler Normal/Kolay'da bitiyor
- [ ] Sonraki fikirler: botun KOLOS'ta kaçınması (Zor dengesini ölçmek için), dokunmatikte nişan yardımı, başarım ilerlemesi için toast (ör. "Arşivci 12/15")

## M16 — Modlar ve tekrar oynanabilirlik turu
- [x] Arena / Hayatta Kalma: dalgalar (tüm tipler + Siper), dalga arası çiçek seçimi, tek can, zorluk başına en iyi puan/dalga
- [x] Hız koşusu: bölüm + toplam süre, zorluk başına en iyi süreler, Ayarlar'da zamanlayıcı
- [x] Bölüm 2 gizli alanı bölümün ileri kısmına (balkon)
- [x] Bölüm 1'de isteğe bağlı parkur + bonus çiçek, Bölüm 1-2'de yeni düşman yerleşimleri
- [x] Oynanış botu: dövüşte sıkışınca geri çekil + yandan dolan, Gözcü'ye ateş
- [ ] Sonraki fikirler: arenada mini boss ve başarımlar, hız koşusu ara süreleri, parkurun diğer bölümlere yayılması

## M13+ — Cila turları
- [x] Bellek: bölüm geçişlerinde GPU geometri/materyal sızıntısı giderildi
- [x] Robot gözleri kafaya oturtuldu, Işık Çiçeği referans paleti, taneli ıslak asfalt, sıcak vitrinler, kablo demetleri
- [x] Otomatik kalite düşürme, shader ön derleme, buhar bacaları
- [x] Hata: kalkan balonu sonuç ekranında kalıyordu
- [~] Referans görsele yakınlık turları, performans, denge, efektler

## M17 — Yayın ve cila turu (Tur 4)
- [x] GitHub Pages: Actions tabanlı dağıtım (`deploy-pages`), vite base `/son-cicek/`, Pages kapalıyken yeşil + uyarı
- [ ] Pages'i etkinleştir (depo sahibi: depoyu aç ya da planı yükselt, Source: GitHub Actions)
- [x] Telefonda yatay ekranda ana menü kırpılması (iki sütun menü)
- [x] Parkur/gizli kutular bölüm materyalleriyle + lamba şeritleri, oyuncu dolgu ışığı, Arena/zamanlayıcı HUD stili
- [x] 60 FPS hedefi: dinamik çözünürlük, telefonda varsayılan Orta
- [x] Ses: stereo/rüzgârlı yağmur, zemine göre adım, vuruş/çiçek cilası, bölüm melodisi, 3 fazlı boss müziği, `audiotest`
- [x] README: kontroller, çalıştırma, testler, canlı site durumu, özellikler
- [ ] Sonraki fikirler: gerçek cihazda FPS ölçümü (telefon), dinamik çözünürlüğü Ayarlar'da kapatma seçeneği, adım sesinde su birikintisi tespiti (zemin dokusundan), Arena dalga doğuşuna ses/efekt

## Açık şehir
- [x] Tek bağlı, serbest gezilen harita: 4 mahalle + Kalp Ağacı meydanı
- [x] Serbest görev sırası, mini harita, tam harita, hedef seçimi, mahalle bazlı kayıt
- [ ] Gerçek telefonda performans ölçümü
