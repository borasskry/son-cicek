# Son Çiçek

> Yağmur hiç dinmeyen, insanların terk ettiği neon bir şehirde son çalışan bakım robotu **PAS-7**,
> asfaltın çatlağında parlayan bir çiçek bulur. Çiçekler, şehri zombiye çeviren **Gri Çürüme**
> virüsüne karşı panzehirin parçalarıdır. PAS-7 onları toplayıp şehrin merkezindeki **Kalp Ağacı**'nı
> yeniden canlandırmak zorundadır.

Tarayıcıda çalışan, üçüncü şahıs 3D aksiyon-macera oyunu. Vite + Three.js + postprocessing.
**Tüm modeller, dokular, sesler ve müzik kodla prosedürel olarak üretilir** — dışarıdan hiçbir asset yok.

![Ana menü](docs/screens/latest-menu.png)

## Oyna

**Canlı site (GitHub Pages):** https://borasskry.github.io/son-cicek/

> **Durum:** Dağıtım hattı hazır, ama site şu an yayında değil: depo **gizli** ve Pages etkin değil
> (gizli depolarda Pages ücretli GitHub planı ister). Depo sahibinin bir kerelik yapması gerekenler:
> 1. Depoyu herkese açık yap (Settings → General → Danger Zone → Change visibility) **ya da** Pages'i destekleyen bir plana geç.
> 2. Settings → **Pages → Build and deployment → Source: "GitHub Actions"**.
>
> Sonra `main`'e her push'ta `.github/workflows/pages.yml` oyunu derler (`npm ci && npm run build`) ve
> `actions/deploy-pages` ile yayınlar. Pages kapalıyken iş yine yeşil biter, dağıtım adımı "Pages kapalı" uyarısıyla atlanır.

### Yerelde çalıştırma

Node 20+ gerekir (CI Node 22 kullanır).

```bash
npm install
npm run dev          # http://localhost:5173/son-cicek/
```

Üretim derlemesi (Pages alt yolu `/son-cicek/` için):

```bash
npm run build        # dist/
npm run preview      # http://localhost:4173/son-cicek/
```

### Otomatik testler

Testler kök adreste çalışan bir derleme bekler:

```bash
npm run build:test   # base ./ ile dist-test/
npm run serve:test   # http://localhost:4173/
```

Sonra ayrı bir terminalde (Playwright + headless Chromium):

| Komut | Ne doğrular |
|---|---|
| `node tools/worldplay.cjs http://localhost:4173/ roofs,market,factory,canal` | Oynanış botu açık şehri verilen mahalle sırasıyla, hiç ışınlanmadan jeneriğe kadar oynar |
| `node tools/worldtest.cjs` · `worldsave` | Haritada her şeye yürünebilir mi, harita dışına çıkılabiliyor mu; kayıt, devam, ölüm, meydan savaşı |
| `node tools/playthrough.cjs http://localhost:4173/ 1,2,3,4,5 normal` | Eski düz test sokakları (`?level=1..5`) |
| `node tools/arenatest.cjs` · `speedtest` · `parkourtest` · `secrettest` | Arena, hız koşusu, parkur, gizli alanlar |
| `node tools/fighttest.cjs` | Dövüş: her hamle, her robotun karşılığı; yumruğa basıp duran bot ile parıltıya yanıt veren botu karşılaştırır |
| `node tools/difftest.cjs` · `achtest` · `combotest` · `aitest` | Zorluk, başarımlar, çiçek güçleri/kombo, düşman YZ |
| `node tools/touchtest.cjs` · `padnavtest` | Dokunmatik kontroller, gamepad ile menü/ayarlar |
| `node tools/audiotest.cjs` | Tüm ses efektleri, müzik modları, boss fazları, kırpılma yok |
| `node tools/glbtest.cjs` | GLB karakter altyapısı: varsayılan prosedürel, meshopt + Draco test modeli, animasyon durumları, eksik dosyada geri dönüş, düşman/boss GLB |
| `node tools/glbperf.cjs` | Telefon emülasyonunda (Pixel 7, Orta, CPU 4×) prosedürel ve GLB karakter maliyeti |

Geliştirici URL parametreleri: `?level=6` (açık şehir), `?level=1..5` (eski düz test sokakları), `&skip` (giriş sahnesini atla), `&q=low|medium|high|ultra` (grafik kalitesini sabitle).
GLB karakter denemesi: `?pas7=robot-expressive` (CC0 test modeli; `cakal`, `hantal`, `gozcu`, `siper`, `kolos` da olur), `?pas7=models/x.glb` (public/ altındaki dosya), `?glb=0` (her şey prosedürel). Meshy model planı ve kredi kuralları: [ASSETS.md](ASSETS.md).

## Kontroller

| Eylem | Klavye / Fare | Gamepad | Dokunmatik |
|---|---|---|---|
| Hareket | WASD / Ok tuşları | Sol çubuk | Sol sanal çubuk |
| Kamera | Fare (tıklayınca imleç kilitlenir) | Sağ çubuk | Ekranın sağında sürükle |
| Zıpla (erken bırakınca kısa zıplar) | Boşluk | A | ⤒ |
| Atılma (dash) | Shift | LB / LT | » |
| Vur (basılı tut: ağır vuruş) | Sol tık / J | X | ✊ |
| Savun (tam zamanında: savuştur) | C / L / Orta tık | RB | ⛨ |
| Bitir (dengesi kırılan robotun yanında) | Sol tık / J | X | ✊ BİTİR |
| Havada: yere ezme · Atılırken: atılma yumruğu | Sol tık / J | X / RB | ✊ |
| Enerji atışı | Sağ tık / K / F | B / RT | ✦ |
| Etkileşim (not, hologram; kayıt oynarken sonraki satır) | E | Y | E |
| Kamerayı arkaya al | Q | Sağ çubuk tık | — |
| Duraklat | Esc / P | Start | II |
| Menüde gezinme | Ok tuşları / Enter | D-pad / sol çubuk, A | dokun |
| Ara sahneyi atla | Boşluk / Enter | A | dokun |

İpuçları: Gözcü'lerin enerji kürelerini yumrukla geri sektirebilirsin. Kombo çarpanı skoru katlar.
KOLOS'un şok dalgalarının üstünden zıpla; sersemlediğinde göğsündeki çekirdeğe vurmak iki kat hasar verir.
PAS-7'nin sırtındaki batarya aynı zamanda can göstergesidir.
Dokunmatik kontroller telefonda kendiliğinden açılır; Ayarlar'dan zorlanabilir ve solak düzene (düğmeler solda) çevrilebilir.

## Birlikte oyna

2-4 kişi aynı şehirde oynar. Ana menüde **Birlikte Oyna**, biri **Oda Kur** der, diğerleri kodu yazar ya da davet bağlantısını açar. İstenen an katılınır. Görevler, robotlar, çiçekler ve KOLOS ortaktır; düşen arkadaşın yanında durunca ayağa kalkar.

Oyunun sunucusu yoktur: tarayıcılar doğrudan konuşur ([Trystero](https://github.com/dmotz/trystero), MIT), yalnız birbirlerini bulmak için herkese açık buluşma noktaları kullanılır. Bu yüzden oyuncuların IP adresi birbirine görünür ve bazı mobil veri hatlarında bağlantı kurulamayabilir; o zaman Wi-Fi denenmelidir.

## İçerik

- **Modlar**: Hikâye (5 bölüm), **Arena / Hayatta Kalma** (dalga dalga artan robotlar, dalga arası üç çiçekten birini seç, en iyi skor ve dalga kaydı), **Hız koşusu zamanlayıcısı** (bölüm ve tüm oyun süresi, zorluk başına rekor)
- **Zorluk**: Kolay / Normal / Zor (hasar, düşman canı, KOLOS canı); **başarımlar** ve bölümlerde **gizli alanlar** (sandık basamaklı balkonlar, iskeleler), Bölüm 1'de bonus çiçekli **parkur rotası**
- **5 bölüm**, her biri farklı mahalle ve atmosfer:
  1. **Neon Çarşı**: pembe/mavi tabelalı, ıslak çarşı sokağı
  2. **Kanal Mahallesi**: taşmış kanallar, köprüler, tekneler (suya düşmek tehlikeli)
  3. **Pas Fabrikası**: turuncu-kızıl sis, konteynerler, buhar tehlikeleri
  4. **Gökdelen Çatıları**: çatılar arası zıplama, şimşekler, aşağıda şehrin ışıkları
  5. **Final: Kalp Ağacı**: merkez meydan ve boss **KOLOS**
- Çiçek türleri: Işık (puan), Yıldız (nadir, çok puan), Şifa (can), Volt (geçici aşırı yük: bedava enerji atışı), Kalkan (geçici koruma), **Rüzgâr** (hız + havada ikinci zıplama), Kök Çiçeği (bölüm hedefi)
- **Güç sinerjileri**: iki güç aynı anda açıkken — Volt+Kalkan = *Fırtına Kalkanı* (yakındaki robotları otomatik çarpar), Volt+Rüzgâr = *Yıldırım Adımı* (atılırken geçtiğin robotlar çarpılır), Kalkan+Rüzgâr = *Kasırga* (dokunduğun robotlar savrulur)
- **Çiçek zinciri**: 4,5 sn içinde art arda toplanan çiçekler artan bonus verir
- Dövüş: dokunuş = hafif vuruş, basılı tutma = ağır vuruş (kombo adımına göre sert yumruk, havaya kaldırma, çevreyi süpürme), **savuşturma** (sarı parıltı), **kıl payı kaçış** (zaman yavaşlar), denge kırma ve **bitiriş**, duvara çarptırma, robotu robota fırlatma, havadan ezme, atılma yumruğu, mermiyi geri yollama
- **Silah kapma**: yıkılan Hantal, Siper, Gözcü ve Bıçkın'ın çekici, kalkanı, topu, kılıcı birkaç vuruşluğuna PAS-7'nin olur
- **Çevre**: varile vur, robotların üstünde patlasın; suya basan robota ateş et, hepsi çarpılsın
- **Seçkin robotlar**: Öfkeli, Elektrikli, Zırhlı, Kararsız; her biri başka bir karşılık ister, iki kat parça verir
- **Dövüş Denemeleri** (Arena menüsü): altı kısa kural, bronz, gümüş ve altın madalya, parça ödülü
- **Atölye** (duraklatma menüsü): robotlardan düşen parçalarla dokuz kalıcı geliştirme
- 8 robot tipi: **Hantal** (zırhlı; hücumunu duvara çarptır), **Çakal** (aynı yumruğu ezberleyip kaçar), **Gözcü** (uzaktan ateş; mermisini geri yolla), **Siper** (önden kapalı; ağır vuruşla kır), **Saatli** (koşup patlar; diğerlerinin üstüne yumrukla), **Vızıltı** (uçan drone), **Onarıcı** (diğerlerini iyileştirir), **Bıçkın** (düellocu; üç vuruşunu savuştur)
- Yapay zekâ: devriye → fark etme → grup alarmı → kovalama → oyuncuyu kaybedince son görülen yerde **arama**; aynı anda en fazla 2 yakın dövüşçü saldırır, diğerleri çevrede döner
- **KOLOS**: 3 faz, faz geçişlerinde kısa ara sahne ve destek çiçekleri; ezme, süpürme, mermi yağmuru, **kök dikenleri** (yerde uyarı halkası), lazer (önce nişan ışını), minyon çağırma
- Hit-stop, ekran sarsıntısı, kıvılcımlar, kombo ve skor sistemi, bölümler arası kesintisiz geçiş (istatistik ekranı yok, puan devam eder), localStorage en yüksek skor
- **Kalıcı kontrol noktaları**: yakılan işaret ilerlemeyi kaydeder; ana menüdeki *Devam Et* son kontrol noktasından açar. Duraklatmada *Kontrol noktasından başla* ve *Bölümü yeniden başlat*. Ayarlar: grafik kalitesi, ses seviyeleri, hassasiyet, Y ekseni, sarsıntı, FPS
- Ara sahneler (sinema bantları + altyazı): bölüm giriş/çıkışları, bölüm içinde tetiklenen sahneler (ör. Bölüm 3'te yarım kalmış KOLOS prototipi), boss faz geçişleri, final sinematiği ve jenerik
- Bulunabilir notlar, Dr. Elif Arslan'ın hologram kayıtları ve kırmızı **MERKEZ** kayıtları; ana menüdeki **Arşiv**'den bulunanlar yeniden okunabilir
- Prosedürel Web Audio (hiç ses dosyası yok): geniş stereo, rüzgârla dalgalanan yağmur ve tente damlaları; zemine göre adım (ıslak asfaltta sıçrama, platformda metal); komboyla yükselen vuruşlar; çiçek çanları; her bölümün kök notasından üretilen kendi melodisi; KOLOS'un fazıyla hızlanan, sertleşen boss müziği

## Görsel teknik

- **Hacimsel sis ve ışık huzmeleri**: ekran-uzayı raymarch (düşük çözünürlük + bulanıklaştırma), her sokak lambası ve neon bir ışık kaynağı; lambalar aşağı bakan koni şeklinde huzme verir
- **Islak asfalt**: prosedürel doku + çatlaklar + dünya-uzayı su birikintileri (pürüzlülük haritası) + damla halkası normalleri; **düzlemsel yansıma** (dikey sürtünme bulanıklığı, fresnel)
- **Post-process zinciri**: SSAO (N8AO), alan derinliği (bokeh), mipmap bloom, ACES film tonlama, sinematik renk derecelendirmesi (soğuk gölge / sıcak parlak split-tone, hafif doygunluk düşürme), vinyet, film grenli gürültü, kromatik sapma, SMAA
- **Menü sahnesi (referans kompozisyonu)**: asfalt çatlağından çıkan altın Işık Çiçeği, ona uzanan paslı robot; poz çekimlerinde soğuk dolgu ışığı, çiçeğin alçak ve kısa menzilli sıcak ışığı yalnızca zemini ve eli ısıtır
- **Parçacıklar**: yüzeyin gerçek yüksekliğine düşen yağmur sıçramaları (yakındaki neonun rengini alır, robotların kafasında da sıçrar); HDR, iz bırakan, soğudukça kızaran kıvılcım şeritleri; arızalı lamba ve neonlardan ara ara kıvılcım yağmuru
- **Robot detayı**: paslı metal dokusunda kaydırmalı panel çizgileri ve perçinler, göçük ve yanık izi (düşmanlarda daha fazla), geometrik cıvatalar; shader'da kayan yağmur damlaları, ıslak izler ve yukarı bakan yüzeylerde ıslak parlama; parlayan gözler + gözlerden ileri vuran mavi ışık konisi
- Prosedürel neon ortam haritası (PMREM) — metaller karanlıkta bile neonu yansıtır
- Işık havuzu: sabit sayıda gerçek nokta ışık, kameraya en yakın yayıcılara dinamik atanır

### Grafik kalitesi (Ayarlar → Grafik kalitesi)

| | Düşük | Orta | Yüksek | Ultra |
|---|---|---|---|---|
| Piksel oranı (üst sınır) | 1.0 | 1.0 | 1.5 | 2.0 |
| Yansıma çözünürlüğü | 0.2 | 0.35 | 0.5 | 0.75 |
| Hacimsel sis | – | ¼ çöz., 10 adım | ⅓ çöz., 14 adım | ½ çöz., 20 adım |
| SSAO | – | yarım çöz. | yarım çöz. | tam çöz. |
| Alan derinliği | – | – | ✓ | ✓ |
| Yağmur damlası | 2 500 | 5 000 | 8 000 | 12 000 |

Telefon/tablette ilk açılışta **Orta**, masaüstünde Yüksek seçilir. Hedef 60 FPS: kare süresi uzarsa **dinamik çözünürlük** çizim çözünürlüğünü %10 adımlarla %60'a kadar düşürür, rahatlayınca geri çıkarır (FPS göstergesi açıksa yüzde de görünür). Bu yetmezse ve kaliteyi kendin seçmediysen oyun bir (en fazla iki) kalite seviyesi düşürüp haber verir. URL'de `?q=ultra` gibi bir parametre kaliteyi sabitler (otomatik ayarlar o zaman kapalı).

Referansla yan yana (solda referans görsel, sağda oyunun gerçek zamanlı menü sahnesi):

![Referans karşılaştırması](docs/screens/latest-compare.png)

| | |
|---|---|
| ![Kanal](docs/screens/latest-kanal.png) | ![Fabrika](docs/screens/latest-fabrika.png) |
| ![Çatılar](docs/screens/latest-catilar.png) | ![KOLOS](docs/screens/latest-boss.png) |

## Proje yapısı

```
src/core      matematik, gürültü, girdi (klavye/fare/gamepad/dokunmatik)
src/gfx       renderer + efekt zinciri, prosedürel dokular, yansıma, ortam haritası, parçacıklar
src/world     bölüm inşası, sahne objeleri, temalar, çarpışma, ışık havuzu, yağmur, Kalp Ağacı
src/entities  PAS-7, zombi robotlar, KOLOS, çiçekler, notlar/hologramlar/checkpoint
src/game      oyun döngüsü, dövüş, kamera, ara sahneler, bölüm ve hikâye verisi
src/audio     prosedürel ses ve müzik
src/ui        menüler ve HUD
src/modes     Arena ve hız koşusu
tools/        Playwright ile ekran görüntüsü ve otomatik oyun testleri
```

Kararların gerekçeleri `DECISIONS.md`, yol haritası `ROADMAP.md`, gelişim günlüğü `PROGRESS.md` içinde.

## Gece neler yapıldı

Boş bir depodan başlanarak tek gecede:

1. **M1: çekirdek**: Vite/Three/postprocessing iskeleti; ıslak neon sokak; prosedürel paslı robot PAS-7 (kocaman mavi gözler, prosedürel yürüme/saldırı/diz çökme animasyonları); çiçekler; 3 zombi tipi ve yapay zekâ; dövüş; HUD; menüler; prosedürel ses/müzik; Bölüm 1.
2. **Bölümler 2–5**: kanal, fabrika, çatı ve meydan yerleşimleri, her biri kendi renk teması, sisi, hava durumu ve tehlikeleriyle.
3. **KOLOS ve final**: üç fazlı boss, Kalp Ağacı, final sinematiği (yağmurun dinmesi) ve kayan jenerik.
4. **Hikâye**: tüm bölümlerin giriş/çıkış ara sahneleri, notlar, hologram kayıtları.
5. **Cila**: referans görsele göre aydınlatma/yansıma ayarları, pencere dokuları, boss kamerası, okunabilirlik (sırt bataryası = can), oyun-zamanlı zamanlayıcılar.
6. **Yayın**: GitHub Actions → GitHub Pages (`actions/deploy-pages`, vite `base: '/son-cicek/'`).
7. **Grafik turu (referansa yaklaşma)**: hacimsel sis + lamba huzmeleri, su birikintili ıslak asfalt, SSAO + alan derinliği, yağmur sıçramaları ve kıvılcımlar, paslı panel/perçin/hasar dokuları, ıslak damla shader'ı, göz ışığı, renk derecelendirmesi; menü sahnesi referans görsele göre yeniden ışıklandırıldı (çiçeğe uzanan el, okunan mavi gözler, görünür çatlak, puslu sokak sonu). Dört kalite seviyesi (Düşük/Orta/Yüksek/Ultra).
8. **Grafik turu 2–3**: robot gözleri kafaya düzgün oturtuldu (önceden kafatası gözlerin ortasını örtüyordu, artık referanstaki gibi iki büyük yuvarlak göz), ıslak metal ayna yerine saten; Işık Çiçeği referans zambağına göre yeniden renklendirildi (altın kalp, buz-beyazı yaprak, camgöbeği kenar); ıslak asfalt tek parça ayna yerine taneli parlama; menü kamerası yaklaştı; buhar bacaları; otomatik kalite düşürme; bölüm geçişlerindeki GPU bellek sızıntısı giderildi.
9. **Oynanabilirlik turları**: dokunmatik ve gamepad kontrolleri, zorluk seviyeleri, başarımlar, gizli alanlar, Arena modu, hız koşusu zamanlayıcısı, Bölüm 1 parkuru, 5 bölümü bitiren Playwright oynanış botu.
10. **Cila turu**: Pages dağıtımı, telefonda yatay menü düzeni, parkur/gizli kutular bölüm materyalleriyle ve lamba şeritleriyle, oyuncu dolgu ışığı, Arena/zamanlayıcı göstergeleri ana HUD stilinde, dinamik çözünürlük, prosedürel ses/müzik cilası.

Her adımda `npm run build` temiz geçti; oyun headless Chromium (Playwright) ile açılıp ekran görüntüsüyle kontrol edildi ve otomatik oyun testleri (`tools/playtest.cjs`, `tools/bosstest.cjs`) konsol hatası olmadan çalıştı.
