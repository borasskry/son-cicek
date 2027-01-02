// The story as one open city (see world/city.js for the map). Everything here is a place, not a stage:
// districts can be visited in any order, each one holds a Kök Çiçeği guarded in its landmark, and the
// Heart Tree in the middle answers once all of them are found. How each one is won differs: see src/missions/.
//   x: west − / east +   z: north − / south +   streets at ±36 and ±108, blocks centred on 0 / ±72
// y is found from the ground unless given (only needed on roofs, containers and bridges).
import { LEVELS, STORY } from './levels.js';
import { ROOF } from '../world/city.js';

const F = (type, x, z, y, scale = 1) => ({ type, x, z, y, scale });
const E = (type, x, z, patrol, y) => ({ type, x, z, y, patrol });
const B = (x, z, y) => ({ x, z, y }); // beacon (checkpoint)
const note = (id, x, z, y) => ({ ...LEVELS.flatMap((l) => l.notes || []).find((n) => n.id === id), x, z, y });
const holo = (id, x, z, yaw, y) => ({ ...LEVELS.flatMap((l) => l.holos || []).find((n) => n.id === id), x, z, yaw, y });
// parkour / ledge boxes written around a local origin, moved to where they stand in the city
const at = (boxes, dx, dz, dy = 0) => boxes.map(([x, y, z, ...r]) => [x + dx, y + dy, z + dz, ...r]);
const shots = (list, dx, dz) => list.map((s) => ({ ...s, cam: s.cam.map(([x, y, z]) => [x + dx, y, z + dz]), to: s.to.map(([x, y, z]) => [x + dx, y, z + dz]) }));
const LEDGE = [[0, 0.15, 3.6, 1.1, 0.8, 1.1, 'crate'], [0, 0.15, 2.4, 1.1, 1.6, 1.1, 'crate'], [0.15, 2.4, 0, 1.7, 0.15, 3.4, 'metal'], [0.15, 2.55, -1.67, 1.7, 0.9, 0.06, 'metal'],
  [0.85, 0.15, -1.5, 0.1, 2.25, 0.1, 'deco'], [0.85, 0.15, 1.5, 0.1, 2.25, 0.1, 'deco']];
const R = ROOF;

export const START = { x: -36, z: 94 };
export const CITY = {
  id: 'sehir', name: 'Neonkent', title: 'Son Çiçek', place: 'Neonkent', theme: 'market', layout: 'city', world: true, boss: true, seed: 2077, par: 1800,
  start: START, heroCrack: { x: -35.4, z: 85.5 }, center: { x: 0, z: 0 }, radius: 24, music: { root: 57 }, rain: 1,
  intro: 'cityIntro', outro: 'cityOutro',
  alleys: [{ s: -1, bx: 45, z: 58 }, { s: 1, bx: 45, z: -58 }],
  districts: {
    market: {
      root: 57, rain: 1, line: 'Neon Çarşı. Işıklar hâlâ müşteri bekliyor.',
      kokLine: 'Çarşının Kök Çiçeği. Panzehirin bir parçası.',
      kok: { x: -72, z: 72 }, arena: { x: -72, z: 72, r: 17 }, mission: 'thief',
      flowers: [
        F('buz', -35.4, 85.5, 0, 1.5), F('ates', -38, 73), F('ruzgar', -33, 61), F('buz', -37, 47), F('sifa', -42, 33), F('ates', -58, 37), F('kalkan', -76, 34), F('volt', -93, 38),
        F('ates', -109, 46), F('buz', -105, 64), F('yildiz', -99.8, 78), F('buz', -110, 92), F('ates', -96, 108), F('kalkan', -78, 105), F('ruzgar', -58, 110), F('buz', -36, 106), F('sifa', -64, 60), F('ates', -80, 84),
      ],
      enemies: [
        E('cakal', -35, 55, 3), E('hantal', -62, 36, 3), E('cakal', -90, 33), E('cakal', -95, 40), E('gozcu', -108, 74, 3), E('hantal', -82, 108, 3), E('cakal', -62, 106),
        E('hantal', -72, 66, 2), E('cakal', -66, 79), E('cakal', -78, 80), E('gozcu', -72, 84, 2),
      ],
      notes: [note('n1_1', -43.6, 77), note('n1_2', -92, 43.6)], holos: [holo('h1', -63, 28.6, 0)],
      beacons: [B(-28.6, 64), B(-99.6, 56), B(-50, 99.6)],
      secret: { kind: 'alley', z: 58, s: -1 },
    },
    canal: {
      root: 55, rain: 1.2, line: 'Kanal Mahallesi. Suya düşersem devrelerim kısa devre yapar; köprüler ya da iyi bir zıplayış.',
      kokLine: 'Kanalın Kök Çiçeği. Yapraklarında sudan bir ses var.',
      kok: { x: -72, z: -72 }, arena: { x: -72, z: -72, r: 17 }, mission: 'valves',
      flowers: [
        F('kalkan', -36, -20), F('ates', -40.4, -52), F('sifa', -28.8, -62), F('yildiz', -36, -72, 0.05), F('buz', -40, -90), F('buz', -36, -107), F('volt', -56, -112), F('ates', -72, -108, 0.05),
        F('ruzgar', -90, -103.8), F('kalkan', -108, -108), F('buz', -112, -88), F('ruzgar', -103.8, -76), F('ates', -112, -58), F('kalkan', -106, -38), F('ates', -84, -32), F('buz', -58, -40), F('sifa', -62, -81), F('buz', -84, -62),
      ],
      enemies: [
        E('cakal', -40, -48), E('gozcu', -31.5, -84, 2), E('hantal', -54, -104, 2), E('cakal', -88, -112), E('cakal', -84, -104), E('gozcu', -103.6, -62, 2), E('hantal', -112, -76, 2), E('cakal', -62, -31.5), E('cakal', -88, -40),
        E('cakal', -84, -72, 2), E('cakal', -60, -70, 2), E('hantal', -72, -60, 2), E('gozcu', -72, -85, 2),
      ],
      notes: [note('n2_1', -28.6, -48), note('n2_2', -99.6, -92)], holos: [holo('h2', -56, -99.6, 0)],
      beacons: [B(-43.4, -40), B(-99.4, -102), B(-43.5, -101)],
      secret: { kind: 'ledge', flower: [-116.2, 2.55, -66], light: [-115.6, 3.4, -66], boxes: at(LEDGE, -116.2, -66) },
    },
    factory: {
      root: 52, rain: 0.8, line: 'Pas Fabrikası. İlk açtığım gözler burada yandı. Santralin ışıkları doğuda, hâlâ yanıyor.',
      kokLine: 'Fabrikanın Kök Çiçeği. Pasın içinde açmış.',
      kok: { x: 144, z: -66.5 }, arena: { x: 144, z: -72, r: 23 }, mission: 'blackout',
      props: [
        { t: 'container', x: 32.4, z: -58, c: 0x1a4a6a }, { t: 'container', x: 32.4, y: 2.6, z: -61, c: 0x6a5a1a }, { t: 'crate', x: 34.4, z: -54, s: 1.2 }, { t: 'crate', x: 34.4, y: 1.2, z: -54.4, s: 1 },
        { t: 'container', x: 111.6, z: -84, c: 0x2a5a3a }, { t: 'crate', x: 109.6, z: -81.8, s: 1.2 }, { t: 'crate', x: 109.6, y: 1.2, z: -82.4, s: 1 },
        { t: 'container', x: 104, z: -52, c: 0x7a2a1a }, { t: 'vent', x: 36, z: -76, period: 2.8 }, { t: 'vent', x: 60, z: -36, period: 3.2, phase: 1 }, { t: 'vent', x: 64, z: -108, period: 3.2, phase: 2.4 }, { t: 'vent', x: 108, z: -66, period: 2.4 }, { t: 'vent', x: 88, z: -33, period: 2.6, phase: 1.2 },
      ],
      flowers: [
        F('ates', 36, -18), F('ruzgar', 39, -50), F('yildiz', 32.4, -56.6, 2.66), F('buz', 33, -84), F('sifa', 43.6, -92), F('ates', 38, -108), F('kalkan', 54, -104), F('volt', 78, -111), F('ates', 96, -106), F('kalkan', 108, -104),
        F('buz', 111.6, -84, 2.66), F('buz', 105, -72), F('ruzgar', 111, -54), F('ates', 108, -38), F('ruzgar', 82, -39), F('buz', 52, -33), F('sifa', 60, -62), F('ates', 76, -60),
      ],
      enemies: [
        E('hantal', 37, -42, 2), E('cakal', 38, -66), E('gozcu', 34, -94, 2), E('cakal', 58, -110), E('siper', 86, -106, 2), E('cakal', 72, -105), E('hantal', 106, -92, 2), E('siper', 109, -46, 2), E('cakal', 90, -37), E('gozcu', 66, -38, 2),
        E('hantal', 66, -74, 2), E('siper', 78, -70, 2), E('cakal', 74, -80), E('gozcu', 84, -74, 2),
      ],
      notes: [note('n3_1', 28.6, -44), note('n3_2', 99.6, -98)], holos: [holo('h3', 58, -28.6, 0), holo('m3', 115, -60, -Math.PI / 2)],
      wreck: { x: 57.4, z: -66, side: 1 },
      beacons: [B(43.4, -34), B(100.9, -50), B(50, -115.2), B(115.8, -62)],
      secret: { kind: 'alley', z: -58, s: 1 },
    },
    roofs: {
      root: 53, rain: 1.4, lightning: true, line: 'Gökdelenler. Merdivenler yukarı çıkıyor; fırtına orada daha yakın.',
      kokLine: 'Çatıların Kök Çiçeği. Buradan bütün şehir görünüyor.',
      kok: { x: 88, z: 54, y: R.top }, arena: { x: 88, z: 62, rx: 9, rz: 15, y: R.top }, mission: 'storm',
      flowers: [
        F('kalkan', 36, 20), F('ates', 33, 48), F('sifa', 38, 62), F('buz', 35, 84), F('buz', 36, 108), F('ates', 54, 111), F('volt', 74, 105), F('ruzgar', 94, 108), F('buz', 110, 102), F('kalkan', 105, 82), F('ates', 111, 62), F('kalkan', 106, 40), F('ates', 80, 33), F('buz', 54, 38),
        F('buz', 66, 66, R.podium), F('ruzgar', 52, 92, R.a), F('yildiz', 65.2, 88, R.a), F('sifa', 92, 94, R.podium),
      ],
      enemies: [
        E('cakal', 36, 44), E('hantal', 37, 74, 3), E('gozcu', 52, 108, 2), E('cakal', 86, 107), E('siper', 108, 92, 2), E('cakal', 107, 56), E('hantal', 88, 37, 3), E('cakal', 62, 34),
        E('siper', 66, 74, 2, R.podium), E('cakal', 74, 58, 2, R.podium), E('gozcu', 58, 90, 2, R.a),
        E('siper', 60, 50, 2, R.podium), E('cakal', 78, 36, 2), E('cakal', 74, 52, 2, R.podium), E('gozcu', 102, 70, 1.5),
      ],
      notes: [note('n4_1', 50, 84, R.a)], holos: [holo('h4', 74, 84, 0.6, R.b), holo('m4', 99.6, 44, -Math.PI / 2)],
      beacons: [B(43.4, 48), B(90, 115.2), B(72, 78, R.podium), B(75, 94, R.b)],
      // scaffold hanging off the east side of the podium
      secret: { kind: 'ledge', flower: [100.6, R.podium, 86], light: [100.6, R.podium + 1.3, 86], boxes: [[100.4, R.podium - 0.15, 86, 2.8, 0.15, 4, 'metal'], [101.76, R.podium, 86, 0.08, 1, 4, 'metal'], [100.4, R.podium, 87.96, 2.8, 1, 0.08, 'metal'], [100.4, R.podium, 84.04, 2.8, 1, 0.08, 'metal']] },
    },
    plaza: {
      root: 50, rain: 1, line: 'Merkez Meydanı. Kalp Ağacı hâlâ ayakta, ama solgun.',
      flowers: [
        F('ates', 0, 26), F('sifa', -16, 2), F('volt', 16, 2), F('kalkan', 2, -20), F('yildiz', -13, -14), F('ruzgar', 13, 14), F('ruzgar', -13, 14), F('buz', 13, -14),
        // the four blocks around the square
        F('ates', -72, -3), F('sifa', -66, 7), F('kalkan', 72, 3), F('volt', 66, -7), F('ates', 3, -72), F('kalkan', -7, -66), F('buz', -3, 72), F('ruzgar', 7, 66),
      ],
      enemies: [E('cakal', -76, 4, 2), E('gozcu', -68, -6, 2), E('hantal', 74, -3, 2), E('cakal', 68, 6, 2), E('cakal', -4, -76, 2), E('siper', 5, -70, 2), E('cakal', 6, 77, 2), E('cakal', -6, 66, 2)],
      notes: [note('n5_1', 21, 21)], holos: [holo('m5', -20, 20, 2.4)],
      beacons: [B(6, 28.5)],
      secret: { kind: 'ledge', flower: [-60, 2.55, -9], light: [-60.6, 3.4, -9], boxes: at(LEDGE, -60, -9) },
    },
    garden: {
      root: 59, rain: 0.7, line: 'Sera Mahallesi. Toprak kokusu alıyorum. Alıcım bozuk değilse.',
      kokLine: 'Kendi ellerimle büyüttüm. Bahçıvanlık böyle bir şeymiş.',
      kok: { x: 144, z: 72, y: 0.72 }, arena: { x: 144, z: 72, r: 19 }, mission: 'seed',
      flowers: [
        F('ates', 144, 26), F('ruzgar', 126, 3), F('buz', 139, -12), F('yildiz', 133, 11, 0.65), F('sifa', 160, 4), F('volt', 128, -20), F('kalkan', 180, 10), F('ates', 176, -30), F('buz', 182, -66), F('ruzgar', 178, -104),
        F('ates', 120, 38), F('buz', 150, 34), F('kalkan', 178, 44), F('sifa', 184, 76), F('ates', 178, 104), F('volt', 150, 110), F('buz', 124, 108), F('ates', 116, 76), F('yildiz', 152, 60), F('sifa', 136, 84),
      ],
      enemies: [E('cakal', 136, 4, 3), E('hantal', 148, 20, 3), E('gozcu', 166, 12, 2), E('cakal', 178, -12, 3), E('siper', 182, 34, 2), E('cakal', 180, 60, 3), E('cakal', 176, 92, 3), E('hantal', 140, 108, 3), E('gozcu', 118, 92, 2)],
      notes: [], holos: [], beacons: [B(115.8, 8), B(115.8, 62), B(172.2, 40)],
      // only the Ferris wheel gets you up here
      secret: { kind: 'ledge', flower: [158.6, 21.9, -8], light: [158.6, 23.2, -8], boxes: [[158.4, 21.75, -8, 3.4, 0.15, 3.4, 'metal'], [160.06, 21.9, -8, 0.08, 0.9, 3.4, 'metal'], [158.4, 0.15, -8, 0.5, 21.6, 0.5, 'deco']] },
    },
  },
  // crates and planks in the courtyard of the south block
  parkour: { reward: ['yildiz', -11, 3.05, 64.2], light: [-11, 4.3, 64.4], boxes: at([
    [0, 0.15, 10.6, 1.1, 0.8, 1.1, 'crate'], [0, 0.15, 9.4, 1.1, 1.6, 1.1, 'crate'], [0, 2.25, 7.2, 1.2, 0.15, 1.6, 'metal'], [0, 2.25, 4.7, 1, 0.15, 1.2, 'plank'], [0, 2.25, 2.4, 1, 0.15, 1.2, 'plank'], [0, 2.9, 0, 1.6, 0.15, 2, 'metal'],
    [0, 0.15, 7.2, 0.12, 2.1, 0.12, 'deco'], [0, 0.15, 4.7, 0.12, 2.1, 0.12, 'deco'], [0, 0.15, 2.4, 0.12, 2.1, 0.12, 'deco'], [0.65, 0.15, 0, 0.12, 2.75, 0.12, 'deco'], [-0.65, 0.15, 0, 0.12, 2.75, 0.12, 'deco']], -11, 64.4) },
};

// flat lists for the entity spawner (index = save id, so new entries go to the end of a district at your own risk)
const D = Object.entries(CITY.districts);
CITY.flowers = D.flatMap(([k, d]) => [...d.flowers, ...(d.kok ? [{ type: 'kok', scale: 1, ...d.kok }] : [])].map((f) => ({ ...f, district: k })));
CITY.enemies = D.flatMap(([k, d]) => d.enemies.map((e) => ({ ...e, district: k })));
CITY.notes = D.flatMap(([k, d]) => d.notes.map((n) => ({ ...n, district: k })));
CITY.holos = D.flatMap(([k, d]) => d.holos.map((n) => ({ ...n, district: k })));
CITY.beacons = D.flatMap(([k, d]) => d.beacons.map((b) => ({ ...b, district: k })));
CITY.props = D.flatMap(([, d]) => d.props || []);

const [i0, i1, i2] = STORY.intro1;
STORY.cityIntro = [...shots([i0, i1], -36, 88), { ...shots([i2], -36, 88)[0], sub: [[0.2, 'Şehrin beş mahallesinde beş Kök Çiçeği saklı. Kalp Ağacı onları bekliyor.'], [2.8, 'Hangi yoldan gideceğim bana kalmış.']] }];
STORY.cityOutro = shots(STORY.outro5, 0, 48);
