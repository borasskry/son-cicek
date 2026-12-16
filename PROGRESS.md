# PROGRESS

## Günlük
- Depo klonlandı (boştu), referans.jpg eklendi, ROADMAP/DECISIONS oluşturuldu.
- **M1 tamam**: Vite+Three+postprocessing iskeleti; prosedürel ıslak asfalt + düzlemsel yansıma; neon sokak (binalar, tabelalar, lambalar, kablolar, sis kartları, yağmur, halkalar); paslı robot PAS-7 (prosedürel model+animasyon); çiçekler; 3 zombi tipi + AI; dövüş, HUD, menü, ayarlar, prosedürel ses ve müzik; Bölüm 1 (Neon Çarşı). Ekran görüntüleri: docs/screens/latest-*.png
- Not: Headless Chromium SwiftShader ile WebGL çalışıyor; ekran görüntüleri `node tools/shot.cjs <url> <png> [ms] [w] [h] [js]` ile alınıyor (önce `npx vite preview --port 4173`).
- **M2–M9 tamam**: Bölüm 2 Kanal Mahallesi (su, köprüler, tekneler, düşünce suya düşme), Bölüm 3 Pas Fabrikası (konteynerler, buhar tehlikeleri, işaret lambaları), Bölüm 4 Gökdelen Çatıları (çatılar arası zıplama, şimşek, aşağıda şehir ışıkları), Bölüm 5 Final: Merkez Meydanı + Kalp Ağacı + KOLOS (3 faz: ezme/şok dalgası, süpürme, mermi yağmuru, lazer, minyon çağırma; sersemletince çekirdek 2× hasar). Final sinematiği (Kök Çiçeklerini dikme → ağaç çiçeklenir → yağmur diner → PAS-7 oturur) ve kayan jenerik.
- Tüm bölümlerin giriş/çıkış ara sahneleri, notlar ve Dr. Elif Arslan hologram kayıtları yazıldı.
- Boss testi (`node tools/bosstest.cjs`): tetikleme → intro → 3 faz → ölüm → final sinematiği; konsol hatası yok.
- Düzeltmeler: gerçek-zaman `setTimeout` yerine oyun-zamanlı zamanlayıcı (düşük FPS'te boss cesedi sahnede kalıyordu); boss kamerası geri çekilip yukarı bakıyor; vuruş parlaması düz pembe gövde yapıyordu → yumuşatıldı; pencere dokuları iç mekân gradyanı/perde/siluet ile zenginleştirildi; fabrika çok karanlıktı → hemi ışığı ve tabela yoğunluğu artırıldı; robotun sırtına can göstergesi işlevli parlayan batarya eklendi (arkadan okunabilirlik).
- **Pages durumu**: `actions/deploy-pages` 404 verdi (depoda Pages kapalı; API proxy'den kapalı olduğu için buradan açılamadı). Workflow artık `dist/`i `gh-pages` dalına itiyor ve başarılı. Site açılmıyorsa: GitHub → Settings → Pages → *Deploy from a branch* → `gh-pages` / `(root)`. Canlı URL bu sandbox'tan doğrulanamadı (github.io ağ izni yok).
- **Cila turu 1 (referans karşılaştırması)**: menü kadrajı yeniden kuruldu (alçak kamera, robot 3/4 önden çiçeğe uzanıyor, gözler görünüyor); çiçekler zambak formuna geçti (sivri, dışa kıvrılan taç yaprak, altın kalp, parlayan kenar, ercikler); sis renkleri açıldı + ufukta parlayan gökyüzü kubbesi → referanstaki mavi pus ve siluetler.
- **Performans turu**: `tools/perf.cjs` ile ölçüm. Statik mesh birleştirme (`src/gfx/merge.js`) + mesafe ayıklama: Bölüm 1 kare başına çizim çağrısı 2413 → 600, üçgen 415k → 129k (yansıma geçişi dahil).
- Bölüm 2 düzeltmesi: kanal artık arenadan önce havuz duvarıyla bitiyor (hedef çiçek ve arena suyun üstündeydi). Düşmanlar kendiliğinden kenardan/suya düşmüyor (geri itilince düşebilir).
- Tüm bölümler otomatik testte uçtan uca geçiyor (`node tools/playtest.cjs <bölüm>`; 5. bölüm için `node tools/bosstest.cjs`).
- **Grafik turu (kullanıcı önceliği: referansa yaklaşma)**:
  - G1: ekran-uzayı hacimsel sis + lamba huzmeleri (`src/gfx/volumetric.js`), tema başına yoğunluk ayarı.
  - G2: dünya-uzayı su birikintileri, damla halkası normalleri, aşınmış şerit boyası.
  - G3: SSAO (N8AO, Orta'dan itibaren) + alan derinliği (Yüksek/Ultra; menüde sığ odak, oyunda geniş). Ultra'da MSAA yerine SMAA.
  - G4: yağmur sıçramaları (yüzey yüksekliği çarpışma dünyasından, renk en yakın neondan, robot kafalarında da), kıvılcımlar HDR şerit olarak yeniden yazıldı (soğuma rengi, zemin sekmesi), arızalı lamba/neonlardan kıvılcım + çıtırtı sesi.
  - G5: pas dokusuna panel çizgisi/perçin/göçük/yanık; geometrik cıvatalar; `src/gfx/wetrobot.js` ile kayan damlalar ve ıslak parlaklık; oyuncu gözleri daha parlak, gözlerden ileri mavi spot ışık (düşman yüzlerini aydınlatır). Göz halesi arkadan bakınca küçülüyor (çenenin altından sızıyordu).
  - Karşılaştırma: menü görüntüsü referansla (paslı-ıslak robot, mavi gözler, çiçek, ıslak asfalt yansıması, lamba huzmesi) büyük ölçüde örtüşüyor; referans daha soğuk/griye çekik, bizimki daha doygun neon.
  - Test: tüm bölümler `playtest`, boss `bosstest` (headless'ta oyun zamanı ~0.4× aktığı için outro birkaç saniye sonra geliyor) konsol hatasız.

- **Grafik turu 2 (referans karşılaştırması, menü odaklı)**:
  - Renk derecelendirmesi (`src/gfx/grade.js`): ACES sonrası çarpımsal split-tone (soğuk gölge, sıcak parlak), doygunluk 0.86. İlk sürüm toplamsal kaydırmayla siyahları kaldırıyordu → düzeltildi.
  - Menü ışığı: robotun kafasındaki sıcak leke göz spotunun kafatasına girmesinden (spot artık gözlerin gerçek yönünde, yüzün önünde); robotun altın rengine boyanması kahraman çiçeğin ışığındandı (alçak, zayıf, 1.15 m menzil). Poz çekimlerinde (menü/sonuç/sinematik) aynı spot soğuk dolgu ışığı → robot referanstaki gibi gri çelik + sıcak vurgu.
  - Gözler: daha parlak iris dokusu, ince lens, kuru göz kenarı halkası; diz çökme pozunda baş daha az eğik ve kameraya dönük → iki büyük mavi göz okunuyor.
  - Poz: sağ el çiçeğe uzanıyor (referansın hikâye anı), sol el kalkık dizde.
  - Çiçek: altın taç yaprak + ince camgöbeği kenar, doğal yeşil gövde/yaprak. Asfalt çatlağı ışıkla etkileşen decal (koyu yarık + kırık kenar) + kırıntılar (tek InstancedMesh).
  - Pazar ve meydan temalarında daha açık sis + güçlü ufuk parlaması: sokak sonunda puslu derinlik.
  - Giriş sinematiği 2. çekim: PAS-7'nin yüzü, ön planda çiçek. Düşman göz halesi küçültüldü.
  - Test: L1–L4 `playtest` (Çatılar testi düzeltildi: test düşme adımı safePos'u bozuyordu, oyun hatası değil), boss `bosstest` geçti. L1 çizim çağrısı ~695.
- Bellek sızıntısı düzeltildi: bölümler arası geçişte varlık geometri/materyalleri serbest bırakılıyor; tekrar yüklemede GPU geometri/doku sayıları sabit (sızıntı testi: 1→5 iki tur).
- Grafik turu 3: robot gözleri kafaya oturtuldu (artık tam yuvarlak, referanstaki gibi), lens/hale düzeltmesi, ıslak metal saten, çiçek yaprakları, çatlak kenarları, küçük yağmur halkaları.
- Grafik turu 4: asfalt ayna yerine taneli ıslak parlama, Işık Çiçeği referans zambağı paletinde, menü kamerası yakın, gökyüzü pusu, yoğun kablo demetleri, kamera önünde sıçrama bokeh'i yok, vitrinler sıcak amber (referans paleti). Hata: bölüm sonunda kalkan balonu sonuç ekranında kalıyordu → düzeltildi. README'ye referansla yan yana görsel (`docs/screens/latest-compare.png`).
