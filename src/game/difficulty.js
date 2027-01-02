// Difficulty presets. Chosen in the main menu, stored in the save; a saved checkpoint run keeps the
// difficulty it was started with (its checkpoint indices depend on the layout below).
export const DIFFICULTIES = {
  kolay: { id: 'kolay', slots: 1, parry: 1.4, label: 'Kolay', dmg: 0.6, playerHp: 130, enemyHp: 0.8, bossHp: 0.8, cp: 'more', cpHeal: 45, score: 0.8, desc: 'Robotlar daha az vurur, gövde daha dayanıklı, kontrol noktaları sık.' },
  normal: { id: 'normal', slots: 2, parry: 1, label: 'Normal', dmg: 1, playerHp: 100, enemyHp: 1, bossHp: 1, cp: 'normal', cpHeal: 25, score: 1, desc: 'Tasarlandığı gibi.' },
  zor: { id: 'zor', slots: 3, parry: 0.8, label: 'Zor', dmg: 1.3, playerHp: 85, enemyHp: 1.25, bossHp: 1.15, cp: 'less', cpHeal: 10, score: 1.3, desc: 'Ağır hasar, ince gövde, seyrek kontrol noktası. Puan ×1.3.' },
};
export const DIFF_ORDER = ['kolay', 'normal', 'zor'];
export const getDiff = (id) => DIFFICULTIES[id] || DIFFICULTIES.normal;

// Checkpoint list for a level at a difficulty.
//  more:   a beacon is added halfway between the start and each existing beacon (only on walkable ground
//          at the neighbours' height, away from steam vents and the arena), so a death costs half as much
//  less:   only the last beacon of the level survives (the one before the arena / boss stays)
export function checkpointLayout(defs, mode, { startZ, col, hazards = [], arena = null }) {
  if (!defs.length) return [];
  if (mode === 'less') return defs.length > 1 ? [defs[defs.length - 1]] : defs.slice();
  if (mode !== 'more') return defs.slice();
  const out = [];
  let prev = { z: startZ, x: 0, px: defs[0].px ?? 7.4, y: defs[0].y ?? 0 };
  for (const d of defs) {
    const x = ((prev.x ?? 0) + (d.x ?? 0)) / 2, px = ((prev.px ?? 7.4) + (d.px ?? 7.4)) / 2, y = d.y ?? 0;
    const mid = (prev.z + d.z) / 2;
    if (Math.abs(prev.z - d.z) > 24) {
      for (const off of [0, 2, -2, 4, -4, 6, -6, 8, -8]) {
        const z = mid + off;
        if (arena && Math.abs(z - arena.z) < arena.radius + 6) continue;
        if (hazards.some((h) => Math.hypot(h.pos.x - (px - 1.2), h.pos.z - z) < 3)) continue;
        const g1 = col.groundAt(px - 1.2, z, y + 1.5, 0.3), g2 = col.groundAt(px, z, y + 1.5, 0.2), g3 = col.groundAt(px - 2.4, z, y + 1.5, 0.3);
        if ([g1, g2, g3].every((g) => isFinite(g) && Math.abs(g - y) < 0.5)) { out.push({ z, x, px, y: d.y, extra: true }); break; }
      }
    }
    out.push(d);
    prev = d;
  }
  return out;
}

// Open-world beacons, in the order they are written per district: every one of them, or on Zor the first of each district.
export function beaconLayout(list, mode) {
  const all = list.map((b, id) => ({ ...b, id }));
  return mode === 'less' ? all.filter((b, i) => i === 0 || b.district !== all[i - 1].district) : all;
}
