// BİTİR: what PAS-7 does to a robot without balance. Each is a short string of beats; the last one is the payoff.
// beat: a = pose, d = seconds, h = where in the beat it lands (0..1), s = side. go = 'round': slip behind it, 'swing': whirl it around
const b = (a, d, h = 0.45, s = 1, go = null) => ({ a, d, h, s, go });
const F = {
  toss: [b('spin', 0.72, 0.8, 1, 'swing')],
  boot: [b('jab', 0.2, 0.5), b('kick', 0.46, 0.45, -1)],
  juggle: [b('uppercut', 0.34, 0.5), b('hook', 0.24, 0.5, -1), b('finisher', 0.6, 0.6)],
  rush: [b('hook', 0.22, 0.5), b('hook', 0.22, 0.5, -1), b('uppercut', 0.34, 0.5), b('finisher', 0.62, 0.6)],
  crush: [b('kick', 0.38, 0.45, -1), b('heavy', 0.36, 0.45), b('slam', 0.6, 0.55)],
  round: [b(null, 0.34, 2, 1, 'round'), b('kick', 0.36, 0.45, -1), b('heavy', 0.5, 0.45)],
  duel: [b('stab', 0.28, 0.5), b('hook', 0.24, 0.5, -1), b('spin', 0.56, 0.5)],
  swat: [b('chop', 0.5, 0.5)],
  hammer: [b('spin', 0.5, 0.5), b('chop', 0.62, 0.55)],
  blade: [b('stab', 0.26, 0.5), b('hook', 0.22, 0.5), b('hook', 0.22, 0.5, -1), b('spin', 0.56, 0.5)],
  drop: [b('finisher', 0.72, 0.58)],
};
const BY = { cakal: ['toss', 'boot'], onarici: ['toss', 'boot'], saatli: ['boot', 'toss'], gozcu: ['boot', 'toss'], vizilti: ['swat'], siper: ['round'], hantal: ['rush', 'crush'], bickin: ['duel', 'round'] };
let last = '', n = 0;
// to: is there another robot to throw this one at?
export function pickFinisher(e, { weapon, to, boss }) {
  let l = boss ? ['rush', 'drop'] : weapon === 'cekic' ? ['hammer'] : weapon === 'kilic' ? ['blade'] : BY[e.type] || ['drop'];
  if (!to && !boss && !weapon && l[0] !== 'swat' && (e.T?.mass ?? 1) < 1.9) l = ['juggle', 'drop', ...l];
  let k = l[n++ % l.length]; if (k === last && l.length > 1) k = l[n++ % l.length];
  last = k; const beats = F[k]; return { name: k, beats, dur: beats.reduce((a, q) => a + q.d, 0) };
}
