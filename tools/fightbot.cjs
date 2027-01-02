// How the playthrough bots fight: answers glints like a person would (gold = guard, red = dash / jump), winds up
// heavy blows in between and finishes staggered robots. Runs in the page; call before game.step with cleared keys.
module.exports = `window.fightbot = (() => {
  let held = 0, rt = 0, re = null, seen = null, tick = 0;
  return (near, d, dt, keys) => {
    const g = game, P = g.player; tick++;
    const live = (q) => !q.dead && (q.cued || q._cued) && (['windup', 'strike', 'sweep', 'stomp'].includes(q.state)) && !(q.state === 'stomp' && q.t > 1.2);
    const th = [...g.enemies, ...(g.boss?.active ? [g.boss] : [])].find((q) => q.pos.distanceTo(P.pos) < (q === g.boss ? 9 : 6) && live(q) && q !== seen);
    if (seen && !live(seen)) seen = null;
    if (th && rt <= 0) { seen = re = th; rt = 0.16; }
    if (rt > 0) { rt -= dt; if (rt <= 0 && live(re)) { held = 0; if (re.atk?.gold || re.state === 'sweep') keys.guard = true; else if (re.atk?.kind === 'wave' || re.state === 'stomp') keys.jump = true; else keys.dash = true; return true; } if (rt > 0) return true; }
    if (g.fight.finishable(P)) { held = 0; if (tick % 3 === 0) keys.attack = true; return true; }
    if (held > 0) { held -= dt; keys.attack = held > 0; return true; }
    if (d < (near.radius || 0.5) + 2 && !P.atk && tick % 2) { held = 0.45; keys.attack = true; return true; }
    return false;
  };
})()`;
