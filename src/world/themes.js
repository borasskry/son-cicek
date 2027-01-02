// District looks. Light values are physical-ish (three r155+): a grey wall needs roughly hemiInt 2-3 to read as
// mid-grey, so keep hemiInt + moonInt in that range; tools/lighttest.cjs checks the result.
// hemi* = sky fill, moon* = key light (casts the shadows), envInt = reflections on metal/glass, skyGain = horizon glow.
export const THEMES = {
  market: {
    fog: '#566c98', skyGain: 1.5, fogDensity: 0.014, bg: '#2a3a66', hemiSky: '#a8c0f0', hemiGround: '#4a4258', hemiInt: 3.0, moonInt: 3.2, envInt: 0.7,
    neon: ['#2ee8ff', '#ff3fb4', '#7d5cff', '#ff9a3c', '#2ee8ff', '#ff3fb4'], shop: ['#ff9a40', '#ff8a3a', '#7fdcff', '#ffac55', '#ff3fb4', '#2ee8ff'], lamp: '#ff8a3a',
    words: ['OTEL', 'BAR', 'ÇAY', 'RAMEN', '24 SAAT', 'TAMİR', 'KEBAP', 'NEON', 'PANSİYON', 'OYUN', 'ECZANE', 'KAHVE', 'SİBER', 'LOKANTA', 'BERBER', 'KARAOKE', 'DÖNER'],
    vwords: ['OTEL', 'BAR', 'ÇAY', 'RAMEN', 'NEON', 'OYUN', 'SAAT', 'AÇIK', 'KAFE'],
    rain: 1, mist: '#2a4a7a', moon: '#ffe9d6', cableDensity: 1.7, signDensity: 0.75, propDensity: 1,
  },
  canal: {
    fog: '#4a7c80', skyGain: 1.5, fogDensity: 0.016, bg: '#1f4650', hemiSky: '#9fd8dc', hemiGround: '#35484a', hemiInt: 2.9, moonInt: 3.2, envInt: 0.7,
    neon: ['#2bffc6', '#2ee8ff', '#ff5fa8', '#c6ff4d', '#2bffc6'], shop: ['#ffa850', '#9fe8ff', '#2bffc6', '#ff9a50'], lamp: '#ffb060',
    words: ['İSKELE', 'BALIK', 'FERİBOT', 'MEYHANE', 'TERSANE', 'LİMAN', 'KAYIK', 'MİDYE', 'SU'],
    vwords: ['LİMAN', 'BALIK', 'BAR', 'OTEL', 'SU'],
    rain: 1.2, mist: '#1f6a6a', moon: '#fff2dc', vol: { strength: 0.16, densityMul: 0.8 }, cableDensity: 0.8, signDensity: 0.6, propDensity: 0.8,
  },
  factory: {
    fog: '#8a6450', skyGain: 1.5, fogDensity: 0.014, bg: '#4c3430', hemiSky: '#f0c4a0', hemiGround: '#4c3a34', hemiInt: 2.9, moonInt: 3.2, envInt: 0.7,
    neon: ['#ff6a2a', '#ffcc33', '#ff2a40', '#2ee8ff'], shop: ['#ffa850', '#ff9a3c', '#ff8a3a', '#ffb860'], lamp: '#ff9a40',
    words: ['TEHLİKE', 'DÖKÜMHANE', 'HAT 7', 'YÜKSEK VOLTAJ', 'DEPO', 'ÇIKIŞ', 'PRES'],
    vwords: ['DİKKAT', 'HAT', 'GAZ', 'ÇIKIŞ'],
    rain: 0.8, mist: '#7a4a2a', moon: '#ffd8b0', cableDensity: 1.3, signDensity: 0.65, propDensity: 1.3,
  },
  roofs: {
    fog: '#6a5896', skyGain: 1.5, fogDensity: 0.011, bg: '#30285c', hemiSky: '#c0b0f4', hemiGround: '#443a5a', hemiInt: 3.0, moonInt: 3.6, envInt: 0.7,
    neon: ['#d24bff', '#ff3fb4', '#2ee8ff', '#7d5cff'], shop: ['#ff9a40', '#d24bff', '#9fdcff', '#ff8a3a'], lamp: '#ff7ad9',
    words: ['GÖKYÜZÜ', 'ANTEN', 'HOLO', 'KULE', 'YAYIN', 'ZİRVE'],
    vwords: ['KULE', 'HOLO', 'YAYIN'],
    rain: 1.4, mist: '#5a2a8a', moon: '#ffe4d8', cableDensity: 0.6, signDensity: 0.5, propDensity: 1,
  },
  garden: {
    fog: '#5f8a72', skyGain: 1.6, fogDensity: 0.012, bg: '#27503f', hemiSky: '#c8f0c8', hemiGround: '#4a5638', hemiInt: 3.1, moonInt: 3.4, envInt: 0.7,
    neon: ['#8dff6a', '#ffd36b', '#2ee8ff', '#ff7ac0'], shop: ['#ffb850', '#8cff7a', '#ffac55', '#ff9a40'], lamp: '#ffc46b',
    words: ['SERA', 'LUNAPARK', 'FİDAN', 'TOHUM', 'BAHÇE', 'ÇİÇEKÇİ', 'DÖNME DOLAP'], vwords: ['SERA', 'FİDAN', 'ÇİÇEK'],
    rain: 0.7, mist: '#3a7a4a', moon: '#fff4d0', cableDensity: 0.5, signDensity: 0.55, propDensity: 0.6,
  },
  plaza: {
    fog: '#587c6c', skyGain: 1.5, fogDensity: 0.012, bg: '#24463e', hemiSky: '#b4e0c8', hemiGround: '#44503c', hemiInt: 3.0, moonInt: 3.4, envInt: 0.7,
    neon: ['#ffd36b', '#8cff7a', '#2ee8ff', '#ff3fb4'], shop: ['#ffb850', '#ff9a40', '#8cff7a', '#ffac55'], lamp: '#ffc46b',
    words: ['MERKEZ', 'KALP', 'VERDANT', 'PARK'], vwords: ['KALP', 'PARK'],
    rain: 1, mist: '#3a6a4a', moon: '#fff4d8', cableDensity: 0.5, signDensity: 0.4, propDensity: 0.6,
  },
};
