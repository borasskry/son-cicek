# ASSETS — Meshy ile üretilecek modeller

Plan: **Meshy Premium, 3000 kredi, 30 gün.** Bu dosya her harcamadan önce okunur; sıra, bütçe ve kurallar buradadır.
Fiyatlar tahmindir: Meshy API fiyat sayfası (<https://docs.meshy.ai/en/api/pricing>, 17.12.2026'da okundu) ve
`meshy make --dry-run` planlayıcısı (taslak 20 + doku 10 = 30). Gerçek tutar, biten görevin `consumed_credits`
değeridir ve PROGRESS.md'ye o yazılır.

## Kredi koruma kuralları (her harcamadan önce)

1. **Önce dokusuz taslak.** Her model önce yalnız geometri (taslak, 20 kredi) olarak üretilir. Önizleme görseli
   kullanıcıya gösterilir; **onay gelmeden doku, remesh, rig ya da animasyon başlatılmaz.**
2. **Önce ücretsiz yeniden deneme.** Beğenilmeyen taslakta Meshy'nin sunduğu ücretsiz yeniden deneme hakkı varsa
   önce o kullanılır. Ücretli yeni taslak, yalnız tablodaki taslak hakkı içindeyse açılır; hak dolduysa sorulur.
3. **Tek seferde tek model.** Bir modelin zinciri (taslak → onay → doku → rig → animasyon → indirme → oyuna
   ekleme → test) bitmeden sıradaki modele geçilmez. Paralel üretim yok.
4. **Her harcama PROGRESS.md'ye işlenir:** tarih, model, aşama, görev kimliği (task id), harcanan kredi
   (`consumed_credits`), kalan bakiye (`meshy balance`). Bilinmeyen tutar "bilinmiyor" yazılır, sıfır sayılmaz.
5. **Plan dışı harcamadan önce sorulur.** Tabloda olmayan aşama, ikinci varyant, taslak hakkını aşan deneme,
   beklenenden pahalı çıkan bir adım ya da bir modelin tahminini aşması → önce kullanıcıya sorulur.
6. **Ay bitmeden her şey indirilip depoya konur.** Her model biter bitmez ham GLB'ler (dokulu, rig'li, her
   animasyon) `assets-src/meshy/<model>/` altına, oyun sürümü `public/models/` altına konur ve commitlenir.
   Plan bitişinden en az **2 gün önce** son kontrol: Meshy hesabındaki tüm görevler depoda var mı?
   (Meshy'deki indirme bağlantıları kalıcı değildir.)
7. **Yedek 750+ kredi dokunulmaz.** Yalnız başarısız/yetersiz sonuçların yeniden üretimi için, kullanıcı onayıyla.
8. Sıra kayarsa (ör. P1 bitmeden kredi azaldıysa) **öncelik sırasına göre kesilir** ve kullanıcıya sorulur.

## İş akışı (model başına)

1. Bakiye: `meshy balance`. Tahmin: bu tablodaki satır (gerekirse `meshy make "<prompt>" --dry-run`).
2. Taslak: `text-to-3d create --mode preview` (insansı karakterde `--pose-mode a-pose`) ya da `image-to-3d create
   --should-texture false`. Önizleme PNG'si `assets-src/meshy/<model>/` altına indirilir ve gösterilir → **onay**.
3. Doku: `text-to-3d --mode refine --enable-pbr true` (image-to-3D'de retexture). Hedef 2K, oyunda 1024 WebP.
4. Poligon: hedefin üstündeyse `remesh --target-polycount`. LOD yalnız P4'te.
5. Rig + animasyon: `rigging` (yürüme/koşma pakette gelir, ayrıca ücretlenmez) → katalogdan aksiyonlar (`animate`).
6. İndirme → `tools/optimize-glb.sh <ham.glb> public/models/<ad>.glb 1024 [oran]` (meshopt + WebP, **≤ 2 MB**).
7. `src/entities/models.js` → `MODELS.<rol>` satırı (url, height, clips, eyes). Yüklenemezse prosedürel modele döner.
8. `npm run build`, testler, `tools/glbtest.cjs`, oynanış botu, ekran görüntüsü (referans.jpg ile kıyas), commit.

## Bütçe özeti

| Grup | Kredi |
|---|---|
| P1 — Karakterler (PAS-7, Çakal, Hantal, Gözcü, Siper + kalkan, KOLOS) | 533 |
| P2 — Çiçekler ve hikâye nesneleri | 326 |
| P3 — Açık dünya için önemli nesneler | 620 |
| P4 — Kredi kalırsa (genişleme) | 733 |
| **Planlanan toplam** | **2212** |
| **Yedek (dokunulmaz)** | **788** |
| **Plan** | **3000** |

P1 + P2 + P3 = 1479 kredi: oyunun tüm karakterleri, çiçekleri ve açık dünyanın ana nesneleri yarı bütçeyle biter.
P4 ancak P1–P3 bittikten sonra ve kalan bakiyeye göre başlar.

### Birim fiyatlar (tahmin)

| Aşama | Kredi | Not |
|---|---|---|
| Taslak (text/image-to-3D, yalnız geometri, `latest` = meshy-7.5) | 20 | meshy-7 31.12.2026'da emekli; `latest` kullan |
| Doku (refine / PBR, 2K–4K) | +10 | taslak + doku = 30 |
| Retexture | 10 | renk/hasar varyantı, aynı geometri |
| Remesh (poligon hedefi) | 5 | |
| Rig | 5 | yürüme + koşma klipleri pakette |
| Animasyon | 3 / aksiyon | istek başına en çok 10 aksiyon |
| Konsept (image-to-image, nano-banana-2) | 6 | yalnız referans.jpg kırpımlarını temizlemek için |
| Dönüştürme (format) | 1 | GLB yeterli, normalde gerekmez |

### Telefon bütçesi

- Dosya: model başına **≤ 2 MB** (meshopt + WebP 1024). Karakter dokuları 1024, boss ve Kalp Ağacı en çok 2048.
- Üçgen: PAS-7 12k, sıradan düşman 5–8k, KOLOS 20k, çiçek 1.5–3k, nesneler 1–10k.
  Bölüm 1'de aynı anda ~8 düşman + PAS-7 ≈ 70k karakter üçgeni; prosedürel robotlarla bugün ~280k sahne üçgeni çiziliyor.
- Ölçüm: `node tools/glbperf.cjs` (Pixel 7 emülasyonu, Orta kalite, CPU 4× yavaş).

## Model listesi (öncelik sırasıyla)

Sütunlar: tahmini kredi = taslak hakkı (her biri 20) + doku + remesh + rig + animasyon. "taslak 2×20" = en çok iki
ücretli taslak denemesi planlandı (ücretsiz yeniden deneme önce). Prompt'lar kısa tutuldu; Meshy önizlemesine göre
yalnız sıfat düzeyinde değiştirilir.

### P1 — Karakterler

| # | Ad | Prompt (İngilizce) | Tür | Rig / animasyon | Hedef üçgen | Kredi | Hesap |
|---|---|---|---|---|---|---|---|
| 1 | PAS-7 (oyuncu) | `small cute rusty robot, chubby round body, thin arms and legs, huge round glowing blue eyes, rust-orange and brown weathered metal, bolts, scratches, wet metal, A-pose, game character` | image-to-3D (referans.jpg → robot kırpımı → image-to-image: düz arka plan, önden A-poz; `--pose-mode a-pose`) | rig (yürüme+koşma pakette) + bekleme, zıplama, yumruk, aparkat, hasar, ölüm, diz çökme, yere ezme, fırlatma (enerji küresi), atılma, zafer, çiçek dikme (12) | 12k (doku 2K → oyunda 1024 WebP) | **122** | konsept 6 + taslak 3×20 + doku 10 + remesh 5 + rig 5 + anim 12×3 |
| 2 | Çakal | `lean fast zombie robot, hunched forward posture, thin limbs with sharp claws, cracked chassis leaking green and purple virus glow, single red eye, rusty, A-pose, game character` | text-to-3D (`--pose-mode a-pose`) | rig (koşma+yürüme pakette) + sıçrama saldırısı, pençe, hasar, ölüm, seğiren bekleme (5) | 6k | **75** | taslak 2×20 + doku 10 + remesh 5 + rig 5 + anim 5×3 |
| 3 | Hantal | `huge heavy armored zombie robot, thick broken armor plates, glowing red eyes, green virus veins in the cracks, rusty industrial steel, A-pose, game character` | text-to-3D (`--pose-mode a-pose`) | rig (yürüme pakette) + yere vurma, hasar, ölüm, bekleme, kükreme (5) | 8k | **75** | taslak 2×20 + doku 10 + remesh 5 + rig 5 + anim 5×3 |
| 4 | Gözcü — *oyundaki yürüyen Gözcü uçan drone olur (kodda süzülme modu gerekir)* | `flying sniper drone robot, single large red camera eye, long rifle barrel underneath, small thrusters, rusty metal with green virus glow, hovering, game enemy` | text-to-3D | rig yok — süzülme/nişan kodla; namlu ucu çapası | 5k | **55** | taslak 2×20 + doku 10 + remesh 5 |
| 5 | Siper — *kalkan ayrı model (6): rig ve kalkanın düşmesi daha temiz* | `armored zombie robot soldier, broad shoulders, two small amber eyes, rusty armor plates, green virus veins, empty hands, A-pose, game character` | text-to-3D (`--pose-mode a-pose`) | rig (yürüme pakette) + kalkan darbesi, siper bekleme, sendeleme (kalkan kırık), hasar, ölüm (5) | 7k | **75** | taslak 2×20 + doku 10 + remesh 5 + rig 5 + anim 5×3 |
| 6 | Siper kalkanı | `rusty riot shield, rectangular steel plate with a narrow viewing slit, glowing green stripe, game prop` | text-to-3D | — | 1k | **30** | taslak 20 + doku 10 |
| 7 | KOLOS (boss) | `giant industrial boss robot, rusty heavy steel, glowing red core in the chest, single glowing eye, spiked shoulder armor, clawed hands, menacing, A-pose, game boss` | text-to-3D (`--pose-mode a-pose`) | rig (yürüme pakette) + iki elle ezme, süpürme, kükreme, sersemleme, ölüm, lazer pozu, çağırma (7) | 20k (doku 2K) | **101** | taslak 3×20 + doku 10 + remesh 5 + rig 5 + anim 7×3 |

**P1 ara toplam: 533 kredi**

### P2 — Çiçekler ve hikâye nesneleri

| # | Ad | Prompt (İngilizce) | Tür | Rig / animasyon | Hedef üçgen | Kredi | Hesap |
|---|---|---|---|---|---|---|---|
| 8 | Işık Çiçeği (zambak) — *Şifa / Volt / Kalkan / Rüzgâr bu modelin kodda renklendirilmiş hâli (0 kredi)* | `single glowing lily flower, pointed curled petals, pale blue with glowing cyan edges, golden heart, thin green stem with two leaves, stylized game collectible` | image-to-3D (referans.jpg → çiçek kırpımı → image-to-image temiz arka plan) | — | 1.5k | **61** | konsept 6 + taslak 2×20 + doku 10 + remesh 5 |
| 9 | Kök Çiçeği (bölüm hedefi) | `large magical root flower growing from cracked asphalt, nine cream petals with glowing cyan edges, bright white heart, thick roots, stylized` | text-to-3D | — | 3k | **50** | taslak 2×20 + doku 10 |
| 10 | Yıldız Çiçeği | `star-shaped magic flower, eight pink petals, glowing white center, stylized game collectible` | text-to-3D | — | 1.5k | **30** | taslak 20 + doku 10 |
| 11 | Gizli Çiçek | `rare mystical flower, nine lavender petals, soft purple glow, white center, stylized game collectible` | text-to-3D | — | 1.5k | **30** | taslak 20 + doku 10 |
| 12 | Kalp Ağacı (final) | `ancient tree with a glowing heart inside its trunk, twisted roots breaking through city pavement, bare branches about to bloom, magical, stylized` | text-to-3D | — | 15k | **55** | taslak 2×20 + doku 10 + remesh 5 |
| 13 | K-1 enkazı (Bölüm 3) | `retexture of KOLOS: burnt, destroyed, overgrown with moss and small flowers` | retexture (KOLOS taslağı) | — | KOLOS ile aynı | **10** | retexture 10 |
| 14 | Holo projektör | `small rusty holographic projector on a tripod, blue glowing lens, cables, game prop` | text-to-3D | — | 2k | **30** | taslak 20 + doku 10 |
| 15 | Kayıt cihazı (not) | `rugged handheld data tablet, cracked screen glowing blue, rusty casing, game prop` | text-to-3D | — | 1k | **30** | taslak 20 + doku 10 |
| 16 | Kontrol noktası işareti | `robot charging beacon, rusty pillar with a glowing blue ring, cables at the base, game prop` | text-to-3D | — | 3k | **30** | taslak 20 + doku 10 |

**P2 ara toplam: 326 kredi**

### P3 — Açık dünya için önemli nesneler

| # | Ad | Prompt (İngilizce) | Tür | Rig / animasyon | Hedef üçgen | Kredi | Hesap |
|---|---|---|---|---|---|---|---|
| 17 | Sera | `abandoned greenhouse, broken glass panels, rusty steel frame, overgrown plants inside, cyberpunk city, game environment asset` | text-to-3D | — | 10k | **55** | taslak 2×20 + doku 10 + remesh 5 |
| 18 | Sığınak girişi | `underground bunker entrance, heavy rusty blast door, concrete frame, yellow warning stripes, small caged lamp, game asset` | text-to-3D | — | 6k | **55** | taslak 2×20 + doku 10 + remesh 5 |
| 19 | Uçan araba enkazı (+1 renk varyantı) | `wrecked rusty flying car, broken windows, dented panels, cyberpunk, game prop` | text-to-3D + retexture | — | 6k | **45** | taslak 20 + doku 10 + remesh 5 + retexture 10 |
| 20 | Tramvay enkazı | `derelict rusty tram car, shattered windows, faded graffiti, cyberpunk city, game prop` | text-to-3D | — | 8k | **35** | taslak 20 + doku 10 + remesh 5 |
| 21 | Otomat (+ yemek otomatı varyantı) | `cyberpunk vending machine, glowing neon panel, cracked glass front, rusty body, game prop` | text-to-3D + retexture | — | 2k | **40** | taslak 20 + doku 10 + retexture 10 |
| 22 | Neon tabela kasası (dikey) — *yazılar kodda kalır (Türkçe metin + parlama)* | `vertical neon sign housing, empty light box with metal frame and wall brackets, rusty, cyberpunk` | text-to-3D | — | 1k | **30** | taslak 20 + doku 10 |
| 23 | Hologram reklam panosu | `rooftop billboard frame with holographic projector, rusty steel truss, cyberpunk` | text-to-3D | — | 3k | **30** | taslak 20 + doku 10 |
| 24 | Seyyar yemek tezgâhı | `cyberpunk street food stall, small awning, noodle pots, neon lamp, rusty, game prop` | text-to-3D | — | 4k | **30** | taslak 20 + doku 10 |
| 25 | Jeneratör / şarj istasyonu | `industrial power generator with thick cables, rusty, glowing gauges, game prop` | text-to-3D | — | 3k | **30** | taslak 20 + doku 10 |
| 26 | Kırılabilir barikat — *gizli alan girişleri* | `makeshift barricade of rusty metal sheets, planks and pipes, game prop` | text-to-3D | — | 2k | **30** | taslak 20 + doku 10 |
| 27 | Kanal teknesi | `small rusty canal boat with a hanging lantern, cyberpunk, game prop` | text-to-3D | — | 4k | **35** | taslak 20 + doku 10 + remesh 5 |
| 28 | Su kulesi | `rooftop water tower, rusty steel tank on legs, ladder, game prop` | text-to-3D | — | 4k | **35** | taslak 20 + doku 10 + remesh 5 |
| 29 | Telefon kulübesi | `cyberpunk public phone booth, cracked glass, neon trim, rusty, game prop` | text-to-3D | — | 2k | **30** | taslak 20 + doku 10 |
| 30 | Metro girişi | `subway entrance stairs with rusty railing and an empty neon sign frame, cyberpunk` | text-to-3D | — | 5k | **35** | taslak 20 + doku 10 + remesh 5 |
| 31 | Meydan anıtı | `weathered statue of a small robot holding a flower, stone and rust, plaza monument` | text-to-3D | — | 8k | **35** | taslak 20 + doku 10 + remesh 5 |
| 32 | Çöp toplayıcı robot (ortam) | `small boxy garbage collector robot on two legs, faded yellow rusty paint, A-pose, game character` | text-to-3D (`--pose-mode a-pose`) | rig (yürüme pakette) | 4k | **40** | taslak 20 + doku 10 + remesh 5 + rig 5 |
| 33 | Uydu çanağı / anten | `rusty rooftop satellite dish with antenna and cables, game prop` | text-to-3D | — | 2k | **30** | taslak 20 + doku 10 |

**P3 ara toplam: 620 kredi**

### P4 — Kredi kalırsa (genişleme)

| # | Ad | Prompt (İngilizce) | Tür | Rig / animasyon | Hedef üçgen | Kredi | Hesap |
|---|---|---|---|---|---|---|---|
| 34 | Düşman varyantları ×4 | `Çakal alfa (kızıl), Hantal zırhlı, Siper elit, Gözcü keskin nişancı` | retexture | mevcut rig | — | **40** | retexture 4×10 |
| 35 | LOD'lar ×8 | `6 karakter + Kalp Ağacı + Sera için ikinci, düşük poligon seviye` | remesh | — | %40 | **40** | remesh 8×5 |
| 36 | PAS-7 ek animasyonlar | `tırmanma, itme, alma, etrafa bakınma, üzgün bekleme, sert iniş, dönüş, oturma, el sallama, sevinç` | animate | 10 aksiyon | — | **30** | anim 10×3 |
| 37 | Tamirci robot (dost NPC) | `friendly old mechanic robot with a tool belt and a welding arm, rusty green paint, A-pose` | text-to-3D | rig + bekleme, tamir, konuşma, el sallama (4) | 6k | **47** | taslak 20 + doku 10 + rig 5 + anim 4×3 |
| 38 | Bahçıvan robot (dost NPC) | `gentle gardener robot with a watering can arm, mossy rusty body, A-pose` | text-to-3D | rig + sulama, bekleme, konuşma, el sallama (4) | 6k | **47** | taslak 20 + doku 10 + rig 5 + anim 4×3 |
| 39 | Satıcı robot (dost NPC) | `street vendor robot with a small display tray, neon visor, rusty, A-pose` | text-to-3D | rig + bekleme, konuşma (2) | 5k | **41** | taslak 20 + doku 10 + rig 5 + anim 2×3 |
| 40 | Ortam dronları ×2 | `small delivery drone; advertising drone with a tiny screen` | text-to-3D | — (kodla uçar) | 2k | **60** | taslak 2×20 + doku 2×10 |
| 41 | Ek açık dünya nesneleri ×11 | `pazar tezgâhı, iskele/köprü parçası, bozuk trafik ışığı, otobüs durağı, trafo, şarj kapsülü, çiçeklik, su pompası, posta kutusu robotu, kırık bank, reklam totemi` | text-to-3D | — | 1–5k | **350** | taslak 11×20 + doku 11×10 + remesh 4×5 |
| 42 | İkinci boss (ileride) | `tasarım netleşince yazılacak` | text-to-3D (`--pose-mode a-pose`) | rig + 6 animasyon | 20k | **78** | taslak 2×20 + doku 10 + remesh 5 + rig 5 + anim 6×3 |

**P4 ara toplam: 733 kredi**


## CC0 paketlerden alınacaklar (0 kredi)

Tekrar eden, modüler parçalar Meshy ile **üretilmez**; CC0 paketlerden alınır, bölümün ıslak/paslı materyalleriyle
(`level.mats`) giydirilir. İndirmeden önce her paketin lisans dosyası kontrol edilir ve `public/models/cc0/LICENSE.md`'ye yazılır.

| Parça | Aday kaynak (CC0) |
|---|---|
| Bina cepheleri, duvar/köşe/pencere modülleri, çatı kenarları | Kenney *City Kit*, Quaternius *Sci-Fi / Cyberpunk* modüler setler |
| Kaldırım, bordür, rögar, merdiven, korkuluk, çit | Kenney *City Kit (Roads)*, Quaternius |
| Sandık, varil, palet, çöp torbası, trafik konisi, bariyer, konteyner, klima | Kenney, Quaternius, Poly Haven (model) |
| Boru, kablo kanalı, iskele, yangın merdiveni | Kenney *Industrial*, Quaternius |
| Sokak lambası gövdesi, direkler | Kenney, Poly Haven |
| PBR dokular (asfalt, beton, pas, sac) | Poly Haven, ambientCG |

Neon yazılar, yağmur, su, ışık ve sis kodda kalır (Türkçe metin ve bloom kontrolü için).

## Dosya düzeni

- `assets-src/meshy/<model>/` — ham Meshy çıktıları (dokulu/rig'li GLB, animasyon GLB'leri, önizleme PNG, görev
  JSON'u). Oyuna paketlenmez. 50 MB'ı aşan dosya olursa Git LFS'e alınır (GitHub 100 MB'ın üstünü reddeder).
- `public/models/<ad>.glb` — oyunun yüklediği sıkıştırılmış sürüm (≤ 2 MB).
- `public/models/test/` — yalnız altyapı testi için CC0 RobotExpressive (varsayılan değil).

## Altyapı (hazır)

- `src/gfx/glb.js`: GLTFLoader + Draco + meshopt (yalnız model varsa yüklenir), 20 sn zaman aşımı, hata → uyarı + `null`.
- `src/entities/models.js`: rol → model listesi (`MODELS`, şu an hepsi `null` = prosedürel). URL ile deneme:
  `?pas7=robot-expressive`, `?cakal=models/x.glb`, `?glb=0` (her şey prosedürel).
- `src/entities/glbRig.js`: GLB'yi oyunun rig arayüzüne uyarlar (baş/göğüs/el/göz çapaları, vuruş parlaması,
  göz parlaması → bloom, ıslak shader) ve AnimationMixer'ı durum makinesine bağlar
  (bekleme / yürüme / koşma / zıplama / vuruş — oyun vuruş zamanlamasına kilitli / hasar / ölüm / diz çökme).
- `tools/glbtest.cjs`, `tools/glbperf.cjs`, `tools/optimize-glb.sh`.
