import { Game } from './game/game.js';

const game = new Game();
game.init().catch((e) => {
  console.error(e);
  const l = document.querySelector('.loadtxt');
  if (l) l.textContent = 'Hata: ' + (e && e.message ? e.message : e);
});
