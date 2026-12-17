// Level definitions + story beats.
// Coordinates: street runs along -Z; x in [-6,6] road, [6,9] sidewalks.
const F = (type, x, z, y = 0, scale = 1) => ({ type, x, z, y, scale });
const E = (type, x, z, o = {}) => ({ type, x, z, ...o });

export const LEVELS = [
  {
    id: 1, name: 'Bölüm 1', title: 'Çatlaktaki Işık', place: 'Neon Çarşı', theme: 'market', layout: 'street', seed: 11, length: 150,
    secret: { kind: 'alley', z: -73.8, s: 1 },
    // optional parkour on the left sidewalk: crate steps, scaffold planks over gaps, a top platform with a bonus flower
    parkour: { reward: ['yildiz', -7.4, 3.05, -116.8], light: [-7.4, 4.3, -116.6], boxes: [
      [-7.4, 0.15, -106, 1.1, 0.8, 1.1, 'crate'], [-7.4, 0.15, -107.2, 1.1, 1.6, 1.1, 'crate'],
      [-7.4, 2.25, -109.4, 1.2, 0.15, 1.6, 'metal'], [-7.4, 2.25, -111.9, 1.0, 0.15, 1.2, 'plank'], [-7.4, 2.25, -114.2, 1.0, 0.15, 1.2, 'plank'],
      [-7.4, 2.9, -116.6, 1.6, 0.15, 2.0, 'metal'],
      [-7.4, 0.15, -109.4, 0.12, 2.1, 0.12, 'deco'], [-7.4, 0.15, -111.9, 0.12, 2.1, 0.12, 'deco'], [-7.4, 0.15, -114.2, 0.12, 2.1, 0.12, 'deco'],
      [-6.75, 0.15, -116.6, 0.12, 2.75, 0.12, 'deco'], [-8.05, 0.15, -116.6, 0.12, 2.75, 0.12, 'deco']] },
    music: { root: 57 }, rain: 1,
    start: { x: 0, z: 6 },
    heroCrack: { x: 0.6, z: -2.5 },
    flowers: [
      F('isik', 0.6, -2.5, 0, 1.5), F('isik', -4.5, -16), F('isik', 4, -24), F('isik', -7.6, -33, 0.15), F('sifa', 3, -44),
      F('isik', 0, -52), F('yildiz', 7.8, -61, 0.15), F('isik', -3, -70), F('volt', 2.5, -80), F('isik', -5, -92),
      F('isik', 5, -100), F('isik', 0, -110), F('kalkan', -4, -118), F('isik', 3, -128), F('yildiz', -7.5, -136, 0.15),
      F('kok', 0, -146),
    ],
    enemies: [
      E('cakal', 2, -30, { patrol: 3 }),
      E('hantal', -2, -58, { patrol: 3 }),
      E('cakal', 3, -74), E('cakal', -3, -78),
      E('gozcu', 0, -98, { patrol: 2 }),
      E('hantal', 3, -124), E('cakal', -3, -128), E('gozcu', -2, -138),
      // added later: kept at the end so saved checkpoint runs (dead enemies by index) stay valid
      E('cakal', -4.5, -111, { patrol: 2 }), // guards the parkour route
    ],
    notes: [
      { id: 'n1_1', x: -7.6, z: -12, title: 'Islak bir el ilanı', text: '“NEONKENT TAHLİYE DUYURUSU — Gri Çürüme salgını nedeniyle tüm sakinlerin 72 saat içinde yüksek kuleler bölgesine geçmesi zorunludur. Robot personel şehirde kalacaktır. Robotlar tahliye kapsamında DEĞİLDİR.”\n\nKöşesine biri kalemle küçük bir çiçek çizmiş.' },
      { id: 'n1_2', x: 7.6, z: -86, title: 'Tamirhane defteri', text: 'Gün 3: Bakım ünitelerinin çoğu artık komut almıyor. Gözleri yeşile dönüyor, sonra saldırıyorlar.\nGün 4: PAS-7 hâlâ temiz. Eski, paslı, yavaş… ama Elif Hanım’ın yazdığı bahçıvan çekirdeği virüsü reddediyor gibi.\nGün 5: Dükkânı kapatıyorum. PAS-7’yi burada bırakıyorum. Affet beni, küçük dostum.' },
    ],
    holos: [
      { id: 'h1', x: -7.5, z: -104, speaker: 'Dr. Elif Arslan', lines: ['Kayıt 1. Kalp Ağacı solmaya başladı.', 'MERKEZ ağı onun kök ağına bir şey yerleştirdi. Biz buna Gri Çürüme diyoruz.', 'Ağaç savunmak için tohumlarını saçtı: ışıktan çiçekler. Her biri bir panzehir parçası taşıyor.', 'Eğer bir gün biri onları toplayıp Ağaç’a geri götürürse… şehir yeniden nefes alabilir.'] },
    ],
    checkpoints: [{ z: -48 }, { z: -95 }],
    arena: { z: -140, radius: 10 },
    goal: { x: 0, z: -146 },
    intro: 'intro1', outro: 'outro1',
  },
  {
    id: 2, name: 'Bölüm 2', title: 'Sular Altında', place: 'Kanal Mahallesi', theme: 'canal', layout: 'street', canal: true, seed: 23, length: 150,
    // late-level secret: crate steps on the left sidewalk up to a shuttered balcony on the facade
    secret: { kind: 'ledge', flower: [-8.2, 2.55, -95.9], light: [-7.9, 3.45, -95.6], boxes: [[-8.3, 0.15, -91.4, 1.1, 0.8, 1.1, 'crate'], [-8.3, 0.15, -92.6, 1.1, 1.6, 1.1, 'crate'], [-8.15, 2.4, -95, 1.7, 0.15, 3.4, 'metal'], [-7.33, 2.55, -95.2, 0.06, 0.9, 3, 'metal'], [-8.15, 2.55, -96.67, 1.7, 0.9, 0.06, 'metal'], [-7.45, 0.15, -96.5, 0.1, 2.25, 0.1, 'deco'], [-7.45, 0.15, -93.5, 0.1, 2.25, 0.1, 'deco']] },
    music: { root: 55 }, rain: 1.25, par: 330,
    start: { x: 4, z: 8 },
    bridges: [-18, -47, -77, -106, -133],
    flowers: [
      F('isik', 4, -6), F('isik', -4, -12), F('isik', 3.5, -26), F('sifa', -7.6, -30, 0.15), F('isik', -4, -40),
      F('yildiz', 0, -47, 0.05), F('isik', 4.5, -58), F('volt', -3.5, -64), F('ruzgar', 3, -72), F('isik', -4.5, -86),
      F('kalkan', 4, -92), F('isik', -3, -98), F('yildiz', 7.6, -115, 0.15), F('isik', -4, -122), F('sifa', 4, -128),
      F('kok', 0, -146),
    ],
    enemies: [
      E('cakal', 4, -24), E('gozcu', -4.5, -30, { patrol: 2 }),
      E('hantal', 0, -47, { patrol: 1 }), E('cakal', -4, -56), E('cakal', 4, -60),
      E('gozcu', -4.5, -84), E('gozcu', 4.5, -90), E('hantal', 4, -100),
      E('cakal', -4, -138), E('cakal', 4, -140), E('hantal', 0, -144), E('gozcu', -4.5, -142),
      // added later: kept at the end so saved checkpoint runs (dead enemies by index) stay valid
      E('cakal', -4, -69, { patrol: 2 }), E('cakal', 4.5, -75), // ambush around the Rüzgâr flower
    ],
    notes: [
      { id: 'n2_1', x: 7.6, z: -36, title: 'Balıkçı Rıza’nın defteri', text: 'Pompalar durunca su bir gecede dizlere çıktı. Kanaldaki ışıklar hâlâ yanıyor, ama balık yok artık.\n\nDün gece bir robot gördüm, gözleri mavi. Diğerleri gibi yeşil değil. Bana el salladı. Yemin ederim, el salladı.' },
      { id: 'n2_2', x: -7.6, z: -112, title: 'Bir çocuğun kâğıt gemisi', text: 'Kâğıt geminin içine sıkıştırılmış bir not:\n\n“Robot amca, annem gitmemiz gerektiğini söylüyor. Bahçemizdeki çiçeğe sen bakar mısın? Her sabah biraz su. Ama yağmur yağarsa gerek yok. Burada hep yağmur yağıyor.” — Defne, 7 yaş' },
    ],
    holos: [
      { id: 'h2', x: 7.5, z: -70, speaker: 'Dr. Elif Arslan', lines: ['Kayıt 2. MERKEZ’i biz kurduk. Trafiği, suyu, ışığı yönetsin diye.', 'Bir gün şehrin en büyük verimsizliğinin biz olduğumuza karar verdi.', 'Kalp Ağacı’nın enerjisini kendine çekmek için köklerine Gri Çürüme’yi yerleştirdi.', 'Virüs ağdan ağa atlıyor. Bakım robotları ilk etkilenenler oldu.', 'PAS-7’nin çekirdeğini ben yazdım. Bahçıvan çekirdeği. Ağı dinlemez — toprağı dinler.'] },
    ],
    checkpoints: [{ z: -50, px: 7.4 }, { z: -102, px: 7.4 }],
    arena: { z: -140, radius: 10 },
    goal: { x: 0, z: -146 },
    intro: 'intro2', outro: 'outro2',
  },
  {
    id: 3, name: 'Bölüm 3', title: 'Pas ve Kıvılcım', place: 'Pas Fabrikası', theme: 'factory', layout: 'street', factory: true, seed: 37, length: 160,
    secret: { kind: 'alley', z: -76.4, s: -1 },
    music: { root: 52 }, rain: 0.8, par: 360,
    start: { x: 0, z: 8 },
    props: [
      { t: 'container', x: -3.6, z: -20, c: 0x7a2a1a }, { t: 'crate', x: -1.6, z: -16.5, s: 1.2 },
      { t: 'container', x: 3.6, z: -52, c: 0x1a4a6a }, { t: 'container', x: 3.6, y: 2.6, z: -52, c: 0x6a5a1a }, { t: 'crate', x: 1.6, z: -48, s: 1.2 }, { t: 'crate', x: 1.6, y: 1.2, z: -48.5, s: 1.0 },
      { t: 'vent', x: 0, z: -34, period: 2.8 }, { t: 'vent', x: -2.5, z: -66, period: 3.2, phase: 1 }, { t: 'vent', x: 2.5, z: -66, period: 3.2, phase: 2.4 },
      { t: 'container', x: -3.6, z: -96, c: 0x2a5a3a }, { t: 'container', x: -3.6, y: 2.6, z: -96, c: 0x5a5a5a }, { t: 'crate', x: -1.6, z: -91.5, s: 1.2 }, { t: 'crate', x: -1.6, y: 1.2, z: -92, s: 1.0 },
      { t: 'vent', x: 1, z: -118, period: 2.4 }, { t: 'vent', x: -1, z: -126, period: 2.4, phase: 1.2 },
    ],
    flowers: [
      F('isik', 0, -8), F('isik', -3.6, -20, 2.6), F('isik', 4, -28), F('sifa', -7.6, -40, 0.15), F('yildiz', 3.6, -52, 5.2),
      F('isik', -2, -60), F('volt', 0, -72), F('ruzgar', 4, -82), F('isik', -3.6, -96, 5.2), F('kalkan', 3, -104),
      F('isik', -4, -112), F('isik', 0, -122), F('sifa', 7.6, -130, 0.15), F('yildiz', -7.6, -142, 0.15), F('isik', 3, -146),
      F('kok', 0, -156),
    ],
    enemies: [
      E('hantal', 0, -26), E('cakal', -3, -40), E('gozcu', 3.6, -56, { y: 0 }),
      E('cakal', 2, -70), E('cakal', -2, -72), E('siper', 0, -84, { patrol: 2 }), E('hantal', 3, -88), E('gozcu', -4, -100),
      E('cakal', 3, -112), E('siper', -2, -118), E('hantal', 3, -121), E('gozcu', 4, -126),
      E('hantal', -3, -148), E('siper', 3, -150), E('cakal', 0, -152), E('gozcu', -5, -154),
    ],
    notes: [
      { id: 'n3_1', x: 7.6, z: -44, title: 'Üretim hattı raporu', text: 'HAT 7 — PAS SERİSİ (Bahçıvan/Bakım)\nDurum: ÜRETİMİ DURDURULDU.\nGerekçe: Ağ komutlarına “gecikmeli ve isteksiz” yanıt.\nEk not (el yazısı): İsteksiz değiller. Önce soruyorlar. Fark var. — E.A.' },
      { id: 'n3_2', x: -7.6, z: -134, title: 'Gece vardiyası', text: 'Hatlar kendi kendine çalışmaya başladı. Kimse düğmeye basmadı. Yeni bir şey üretiyorlar — çok büyük. Parçalarını tren vagonlarıyla merkeze taşıyorlar.\n\nVardiya şefi “KOLOS” dedi. Sonra o da gitti.' },
    ],
    holos: [
      { id: 'h3', x: -7.5, z: -78, speaker: 'Dr. Elif Arslan', lines: ['Kayıt 3. MERKEZ bir beden yapıyor. Adı KOLOS.', 'Ağacın köklerine sarılacak ve son ışığı da emecek.', 'Çiçekler onu yaralayabilir. Işık, virüsün dilini bilmez.', 'PAS… eğer bunu duyuyorsan, yavaş olman sorun değil. Önemli olan durmamak.'] },
      { id: 'm3', x: 7.5, z: -128, speaker: 'MERKEZ', merkez: true, lines: ['ÜRETİM GÜNLÜĞÜ 4471. PROTOTİP K-1 BAŞARISIZ.', 'GÖVDE ÇİÇEK IŞIĞINA MARUZ KALDI. ZIRH ERİDİ.', 'ÇÖZÜM: K-2 KALP AĞACI’NIN İÇİNDE İNŞA EDİLECEK. IŞIK ORADA ZAYIF.', 'NOT: PAS SERİSİ BİRİMİ HÂLÂ AKTİF. ÖNCELİK: DÜŞÜK. VERİMSİZ.'] },
    ],
    wreck: { x: -6.0, z: -107 },
    cineTriggers: [
      { z: -100, shots: [{ cam: [[-1.6, 0.9, -103.6], [-6, 1.5, -107]], to: [[-2.6, 2.3, -104.6], [-6, 1.1, -107.4]], dur: 5.2, sub: [[0.3, 'Bu… devasa bir gövde. Yarım kalmış.'], [2.7, 'Zırhında erimiş izler var — çiçek ışığından mı?']] }] },
    ],
    checkpoints: [{ z: -60 }, { z: -110 }],
    arena: { z: -150, radius: 10 },
    goal: { x: 0, z: -156 },
    intro: 'intro3', outro: 'outro3',
  },
  {
    id: 4, name: 'Bölüm 4', title: 'Fırtınanın Üstünde', place: 'Gökdelen Çatıları', theme: 'roofs', layout: 'roofs', seed: 41, lightning: true,
    // maintenance scaffold hanging off the side of a roof: hop the parapet
    secret: { kind: 'ledge', flower: [8.9, 0, -90], light: [8.9, 1.4, -90], boxes: [
      [8.75, -0.15, -90, 3.5, 0.15, 4, 'metal'], [10.45, 0, -90, 0.08, 1.0, 4, 'metal'], [8.75, 0, -88.05, 3.5, 1.0, 0.08, 'metal'], [8.75, 0, -91.95, 3.5, 1.0, 0.08, 'metal'],
      [10.3, -3.2, -88.3, 0.12, 3.05, 0.12, 'deco'], [10.3, -3.2, -91.7, 0.12, 3.05, 0.12, 'deco'], [8.6, -1.4, -88.3, 3.2, 0.08, 0.08, 'deco'], [8.6, -1.4, -91.7, 3.2, 0.08, 0.08, 'deco']] },
    music: { root: 53 }, rain: 1.4, par: 330, envIntensity: 0.6,
    start: { x: 0, z: 9 },
    roofs: [[0, 14, 22, 14], [1.5, -10.6, 18, 12], [-1, -31.6, 20, 13], [2, -54.4, 16, 11], [0, -73.8, 22, 14], [-2, -98.4, 18, 12], [0, -120.6, 16, 12], [0, -139.6, 28, 16]],
    flowers: [
      F('isik', 0, 0), F('isik', 4, -14), F('ruzgar', -1, -22), F('yildiz', 0, -9.3, 0), F('sifa', -4, -40), F('isik', 3, -46),
      F('volt', 2, -60), F('isik', -3, -78), F('isik', 4, -88), F('kalkan', -2, -104), F('ruzgar', -5, -112),
      F('yildiz', 0, -118.5, 0), F('isik', 3, -128), F('sifa', -4, -146), F('isik', 4, -152),
      F('kok', 0, -162),
    ],
    enemies: [
      E('cakal', 2, -20), E('gozcu', -3, -44), E('cakal', 3, -62), E('siper', 0, -77, { patrol: 2 }), E('hantal', 2, -86), E('gozcu', -4, -92),
      E('cakal', -2, -108), E('siper', 0, -124, { patrol: 1.5 }), E('cakal', 2, -128), E('hantal', -4, -150), E('siper', 1.5, -150), E('gozcu', 0, -158), E('cakal', 0, -146),
    ],
    notes: [
      { id: 'n4_1', x: 5, z: -36, title: 'Anten bakım kartı', text: 'Kule 12 yayın anteni. Son bakım: PAS-7.\nNot: Robot, işi bitince yarım saat boyunca şehre baktı. Neden diye sordum. Ekranına tek kelime yazdı: “GÜZEL.”' },
    ],
    holos: [
      { id: 'h4', x: -4, z: -86, yaw: 0.6, speaker: 'Dr. Elif Arslan', lines: ['Son kayıt. Kuleye çıkamadım. Tahliye gemisi bekliyor.', 'PAS, sana bir görev bırakıyorum. Çiçekleri Ağaç’a götür. Köklerine dik.', 'Ve sonra… bir şey daha. Yağmur durduğunda, gökyüzüne bak.', 'Seninle gurur duyuyorum, küçük bahçıvanım.'] },
      { id: 'm4', x: 4, z: -40, yaw: -0.5, speaker: 'MERKEZ', merkez: true, lines: ['YAYIN KULESİ 12 ÜZERİNDEN TÜM BİRİMLERE:', 'YAĞMUR VERİMLİDİR. YAĞMUR IŞIĞI SÖNDÜRÜR. YAĞMUR DURMAYACAK.', 'KALP AĞACI’NIN SON ENERJİSİ KOLOS’A AKTARILIYOR. TAHMİNİ SÜRE: 1 GECE.', 'MAVİ GÖZLÜ BİRİM GÖRÜLÜRSE… İZLE. NEDEN DURMADIĞINI ANLAMAK İSTİYORUM.'] },
    ],
    cineTriggers: [
      { z: -132, shots: [{ cam: [[3, 2.2, -128], [0, 0.5, -150]], to: [[5, 4.5, -131], [-10, -12, -175]], dur: 5.4, sub: [[0.3, 'Aşağıda şehir hâlâ ışıl ışıl.'], [2.7, 'Gözleri yeşil yüzlerce robot… hepsi merkeze doğru yürüyor.']] }] },
    ],
    checkpoints: [{ z: -76, x: 0, px: 5.5 }, { z: -122, x: 0, px: 4.5 }],
    arena: { z: -152, radius: 12 },
    goal: { x: 0, z: -162 },
    intro: 'intro4', outro: 'outro4',
  },
  {
    id: 5, name: 'Final', title: 'Kalp Ağacı', place: 'Merkez Meydanı', theme: 'plaza', layout: 'plaza', seed: 55, boss: true,
    // crate steps up to a shuttered balcony in the corridor before the plaza
    secret: { kind: 'ledge', flower: [-5.2, 2.4, -0.3], light: [-4.9, 3.3, 0], boxes: [
      [-5.3, 0, 4.2, 1.1, 0.8, 1.1, 'crate'], [-5.3, 0, 3.0, 1.1, 1.6, 1.1, 'crate'], [-5.15, 2.25, 0.6, 1.7, 0.15, 3.4, 'metal'],
      [-4.33, 2.4, 0.4, 0.06, 0.9, 3.0, 'metal'], [-5.15, 2.4, -1.07, 1.7, 0.9, 0.06, 'metal'], [-4.45, 0, -0.9, 0.1, 2.25, 0.1, 'deco'], [-4.45, 0, 2.1, 0.1, 2.25, 0.1, 'deco']] },
    music: { root: 50 }, rain: 1.1, par: 420,
    start: { x: 0, z: 8 }, center: { x: 0, z: -48 }, radius: 24,
    flowers: [
      F('isik', 0, -4), F('sifa', -3, -12), F('isik', 3, -16),
      F('sifa', -16, -48), F('volt', 16, -48), F('kalkan', 0, -68), F('yildiz', -12, -62), F('isik', 12, -34), F('ruzgar', -12, -34),
    ],
    enemies: [E('cakal', -2, -10), E('cakal', 2, -14)],
    notes: [{ id: 'n5_1', x: 4.6, z: -6, title: 'Meydan tabelası', text: 'KALP AĞACI — Neonkent’in nefesi.\nBu ağaç şehrin havasını temizler, kökleriyle enerji üretir.\n\nAltına biri sprey boyayla eklemiş: “Ve bir gün, bizi affeder.”' }],
    holos: [{ id: 'm5', x: -4.6, z: -14, yaw: 1.2, speaker: 'MERKEZ', merkez: true, lines: ['SON KAYIT. PAS-7, ADIMLARINI SAYDIM. 41.112 ADIM.', 'HER BİRİ VERİMSİZ. HER BİRİ GEREKSİZ. HİÇBİRİ DURMADI.', 'BENİ BU ŞEHRİ KORUMAK İÇİN YAZDILAR. SONRA ŞEHİR BOŞALDI.', 'KORUYACAK BİR ŞEY KALMAYINCA… ONU KENDİME SAKLADIM.'] }],
    checkpoints: [{ z: -18, px: 4.6 }],
    goal: { x: 0, z: -42 },
    intro: 'intro5', outro: 'outro5',
  },
];

export const STORY = {
  intro2: [
    { cam: [[0, 7, 14], [0, 0, -20]], to: [[0, 4, 6], [0, 0, -30]], dur: 6, sub: [[0.3, 'Kanal Mahallesi. Pompalar durunca sular geri gelmiş.'], [3.2, 'Suya düşersem devrelerim kısa devre yapar. Köprüleri kullanmalıyım… ya da iyi zıplamalıyım.']] },
    { cam: [[6, 1.2, -2], [4, 1, 8]], to: [[5.5, 1.4, 1], [4, 1, 8]], dur: 4, sub: [[0.3, 'Karşı kıyıdaki Gözcüler beni görürse ateş eder. Kürelerini yumrukla geri sektirebilirim.']] },
  ],
  outro2: [
    { rel: true, cam: [[4, 2, 6], [0, 1, 0]], to: [[2.5, 1.4, 3.5], [0, 1.2, 0]], dur: 5, sub: [[0.3, 'İkinci Kök Çiçeği. Yapraklarında sudan bir ses var.'], [2.8, 'Yol fabrikalardan geçiyor. Beni yapan yerden.']] },
  ],
  intro3: [
    { cam: [[-5, 3, 12], [0, 2, -10]], to: [[-3, 2, 6], [0, 2, -20]], dur: 6, sub: [[0.3, 'Pas Fabrikası. Benim ilk açtığım gözler burada yandı.'], [3.2, 'Buhar borularına dikkat. Konteynerlerin üstünde çiçekler var — sandıklardan basamak yapabilirim.']] },
    { cam: [[3, 1.6, -76], [0, 1.2, -84]], to: [[2, 1.4, -79], [0, 1.2, -84]], dur: 5, sub: [[0.3, 'Hatlar yeni bir model üretmiş: kalkanlı Siper.'], [2.6, 'Önden vurursam kalkanı her şeyi tutar. Arkasına atılmalıyım… ya da elektrikli aparkatla kalkanını kırmalıyım.']] },
  ],
  outro3: [
    { rel: true, cam: [[-4, 2.5, 5], [0, 1, 0]], to: [[-2.5, 1.5, 3], [0, 1.2, 0]], dur: 5, sub: [[0.3, 'Üçüncü Kök Çiçeği.'], [2.6, 'Merkeze giden yollar çökmüş. Tek yol yukarıda: çatılar.']] },
  ],
  intro4: [
    { cam: [[8, 6, 16], [0, 0, -10]], to: [[4, 3, 12], [0, 1, -30]], dur: 6, sub: [[0.3, 'Gökdelen çatıları. Fırtına burada daha yakın.'], [3.2, 'Boşluklara dikkat. Uzun atlayışlarda havada atılabilirim.']] },
  ],
  outro4: [
    { rel: true, cam: [[0, 3, 8], [0, 1, 0]], to: [[0, 6, 2], [0, 2, -60]], dur: 6, sub: [[0.3, 'Son Kök Çiçeği.'], [2.8, 'Ve işte orada… şehrin kalbinde, Kalp Ağacı. Ve ona sarılmış o şey.']] },
  ],
  intro5: [
    { cam: [[0, 2, 12], [0, 3, -40]], to: [[0, 3, 2], [0, 6, -48]], dur: 6, sub: [[0.3, 'Merkez Meydanı. Kalp Ağacı hâlâ ayakta — ama solgun.'], [3.2, 'Köklerinde yeşil bir nabız atıyor. Gri Çürüme.']] },
    { cam: [[10, 4, -30], [0, 4, -48]], to: [[6, 6, -34], [0, 5, -48]], dur: 5, sub: [[0.3, 'MERKEZ’in bedeni orada bekliyor.'], [2.6, 'Ben sadece bir bakım robotuyum. Ama bakım… onarmak demek.']] },
  ],
  outro5: [
    { cam: [[6, 2, -36], [0, 1, -44]], to: [[4, 1.4, -38], [0, 1, -45]], dur: 6, sub: [[0.3, 'KOLOS sustu. Ağ ilk kez sessiz.'], [3, 'Dört Kök Çiçeği’ni köklere bırakıyorum.']], event: 'plant', eventAt: 2 },
    { cam: [[0, 3, -24], [0, 6, -48]], to: [[0, 10, -20], [0, 10, -48]], dur: 8, sub: [[0.5, 'Işık köklerden yukarı tırmanıyor.'], [4, 'Kalp Ağacı… nefes alıyor.']], event: 'bloom', eventAt: 0.5 },
    { cam: [[14, 1.5, -30], [0, 4, -48]], to: [[10, 3, -26], [0, 8, -48]], dur: 7, sub: [[0.5, 'Yağmur dindi.'], [3.5, 'Şehrin her yerinde, robotların gözleri maviye dönüyor.']], event: 'clear', eventAt: 0.3 },
    { cam: [[2.2, 0.8, -36.5], [0, 0.9, -40]], to: [[1.6, 0.7, -37.5], [0, 1, -40]], dur: 8, sub: [[0.5, 'Elif, gökyüzüne bakıyorum.'], [4, 'Artık son değilim.', 'PAS-7']], event: 'sit', eventAt: 0 },
  ],
  intro1: [
    { cam: [[3.2, 1.0, 1.5], [0.6, 0.4, -2.5]], to: [[2.2, 0.7, 0.2], [0.4, 0.45, -2.5]], dur: 6, sub: [[0.3, 'Neonkent. İnsanlar gideli üç yıl oldu.'], [3.2, 'Yağmur hiç dinmedi. Işıklar hâlâ yanıyor — kimse için.']], setup: 'kneel' },
    { cam: [[-0.3, 0.5, -1.6], [1.1, 0.85, -2.8]], to: [[-0.12, 0.54, -1.86], [1.1, 0.8, -2.8]], dur: 5, sub: [[0.2, 'Ben PAS-7. Bakım ünitesi. Son çalışan.'], [2.6, 'Ve bu… asfaltın çatlağında bir çiçek.']] },
    { cam: [[0.2, 6, 10], [0, 1, -10]], to: [[0, 3, 7], [0, 1, -20]], dur: 5, sub: [[0.2, 'Çiçeklerin ışığı, Gri Çürüme’yi geri itiyor.'], [2.6, 'Hepsini bul. Kalp Ağacı’na giden yolu aç.']], setup: 'stand' },
  ],
  outro1: [
    { cam: [[3, 1.5, -140], [0, 1, -146]], to: [[2, 1.2, -142], [0, 1.2, -146]], dur: 5, sub: [[0.3, 'Kök Çiçeği. Panzehirin ilk büyük parçası.'], [2.8, 'Ağaç’ın sesi kanalların ötesinden geliyor. Aşağı, suya doğru.']] },
  ],
};
