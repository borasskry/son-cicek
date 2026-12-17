// Achievements: unlocked ids (with time) + small counters, kept in their own localStorage key so a
// corrupt or blocked storage never touches the main save. Every storage access is guarded.
const KEY = 'soncicek.ach.v1';

export const ACHIEVEMENTS = [
  { id: 'arsivci', icon: '◉', name: 'Arşivci', desc: 'Tüm notları ve hologram kayıtlarını bul.' },
  { id: 'kusursuz', icon: '◆', name: 'Kusursuz Gövde', desc: 'Bir bölümü hiç hasar almadan bitir.' },
  { id: 'rezonans', icon: '✦', name: 'Tam Rezonans', desc: 'Üç güç sinerjisinin hepsini keşfet: Fırtına Kalkanı, Yıldırım Adımı, Kasırga.' },
  { id: 'bahcivan', icon: '✿', name: 'Bahçıvan', desc: 'Bir bölümdeki bütün çiçekleri topla.' },
  { id: 'zincir', icon: '❀', name: 'Çiçek Zinciri', desc: '5 çiçeği art arda, zinciri koparmadan topla.' },
  { id: 'kombo', icon: '✊', name: 'Kombo Ustası', desc: '25 vuruşluk kombo yap.' },
  { id: 'kalkan', icon: '⛨', name: 'Kalkan Kırıcı', desc: 'Bir Siper\'in kalkanını yere ezme ya da aşırı yük vuruşuyla kır.' },
  { id: 'gizli', icon: '❁', name: 'Kayıp Bahçe', desc: 'Her bölümdeki gizli çiçeği bul.' },
  { id: 'kolos', icon: '☀', name: 'Son Çiçek', desc: 'KOLOS\'u yen ve Kalp Ağacını çiçeklendir.' },
  { id: 'paslanmaz', icon: '⚙', name: 'Paslanmaz', desc: 'Zor zorlukta bir bölümü hiç devre dışı kalmadan bitir.' },
];
const SYNS = ['storm', 'bolt', 'gale'];

export class Achievements {
  constructor(game) {
    this.g = game;
    this.data = { got: {}, syn: [] };
    try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); if (d && typeof d === 'object') this.data = { got: d.got || {}, syn: Array.isArray(d.syn) ? d.syn : [] }; } catch (e) { /* storage blocked or corrupt: start empty */ }
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* private mode / quota: keep in memory */ } }
  has(id) { return !!this.data.got[id]; }
  get count() { return ACHIEVEMENTS.filter((a) => this.has(a.id)).length; }
  unlock(id) {
    if (this.has(id) || !ACHIEVEMENTS.some((a) => a.id === id)) return false;
    this.data.got[id] = Date.now(); this.save();
    (this.g.levelAch || (this.g.levelAch = [])).push(id);
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    this.g.ui.achievement?.(a);
    this.g.audio.play('checkpoint');
    return true;
  }
  synergy(s) {
    if (!SYNS.includes(s) || this.data.syn.includes(s)) return;
    this.data.syn.push(s); this.save();
    if (SYNS.every((x) => this.data.syn.includes(x))) this.unlock('rezonans');
  }
  // progress text for counted achievements (menu screen)
  progress(id) {
    const g = this.g;
    if (id === 'rezonans') return `${this.data.syn.length}/3`;
    if (id === 'arsivci') { const all = g.levels.flatMap((L) => [...(L.notes || []), ...(L.holos || [])].map((e) => e.id)); const f = new Set(g.save.notes || []); return `${all.filter((i) => f.has(i)).length}/${all.length}`; }
    if (id === 'gizli') { const n = g.levels.filter((L) => L.secret).length; return `${(g.save.secrets || []).length}/${n}`; }
    return '';
  }
  checkArchive() {
    const g = this.g, f = new Set(g.save.notes || []);
    const all = g.levels.flatMap((L) => [...(L.notes || []), ...(L.holos || [])].map((e) => e.id));
    if (all.length && all.every((i) => f.has(i))) this.unlock('arsivci');
  }
  // end of a level
  levelDone({ damage, flowersAll, deaths, diff, boss }) {
    if (damage === 0) this.unlock('kusursuz');
    if (flowersAll) this.unlock('bahcivan');
    if (diff === 'zor' && deaths === 0) this.unlock('paslanmaz');
    if (boss) this.unlock('kolos');
  }
  reset() { this.data = { got: {}, syn: [] }; this.save(); }
}
