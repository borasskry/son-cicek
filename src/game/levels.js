// Level definitions + story beats.
// Coordinates: street runs along -Z; x in [-6,6] road, [6,9] sidewalks.
const F = (type, x, z, y = 0) => ({ type, x, z, y });
const E = (type, x, z, o = {}) => ({ type, x, z, ...o });

export const LEVELS = [
  {
    id: 1, name: 'Bölüm 1', title: 'Çatlaktaki Işık', place: 'Neon Çarşı', theme: 'market', layout: 'street', seed: 11, length: 150,
    music: { root: 57 }, rain: 1,
    start: { x: 0, z: 6 },
    heroCrack: { x: 0.6, z: -2.5 },
    flowers: [
      F('isik', 0.6, -2.5), F('isik', -4.5, -16), F('isik', 4, -24), F('isik', -7.6, -33, 0.15), F('sifa', 3, -44),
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
];

export const STORY = {
  intro1: [
    { cam: [[3.2, 1.0, 1.5], [0.6, 0.4, -2.5]], to: [[2.2, 0.7, 0.2], [0.4, 0.45, -2.5]], dur: 6, sub: [[0.3, 'Neonkent. İnsanlar gideli üç yıl oldu.'], [3.2, 'Yağmur hiç dinmedi. Işıklar hâlâ yanıyor — kimse için.']], setup: 'kneel' },
    { cam: [[-1.8, 0.45, -3.8], [0.3, 0.7, -2.2]], to: [[-1.2, 0.5, -3.5], [0.1, 0.8, -2.0]], dur: 5, sub: [[0.2, 'Ben PAS-7. Bakım ünitesi. Son çalışan.'], [2.6, 'Ve bu… asfaltın çatlağında bir çiçek.']] },
    { cam: [[0.2, 6, 10], [0, 1, -10]], to: [[0, 3, 7], [0, 1, -20]], dur: 5, sub: [[0.2, 'Çiçeklerin ışığı, Gri Çürüme’yi geri itiyor.'], [2.6, 'Hepsini bul. Kalp Ağacı’na giden yolu aç.']], setup: 'stand' },
  ],
  outro1: [
    { cam: [[3, 1.5, -140], [0, 1, -146]], to: [[2, 1.2, -142], [0, 1.2, -146]], dur: 5, sub: [[0.3, 'Kök Çiçeği. Panzehirin ilk büyük parçası.'], [2.8, 'Ağaç’ın sesi kanalların ötesinden geliyor. Aşağı, suya doğru.']] },
  ],
};
