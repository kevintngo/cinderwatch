// Each scenario starts with a freshly booted, seeded game.
const { G, UI, PX, step, tick, spawnMonster, hitMonster, setPhase } = window.__cw;
const dt = 1 / 30;
function equal(actual, expected) {
  if (!Object.is(actual, expected)) throw Error('Expected ' + expected + ', got ' + actual);
}
function key(key, modifiers = {}) {
  const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}
function quietBattle() {
  UI.setManual(true);
  G.mons.length = 0;
  G.nextIn = 1000;
}
function lastEnemy(lives, timeout) {
  quietBattle();
  G.lives = lives;
  G.k = 5;
  G.bossWave = true;
  G.clearT = timeout;
  spawnMonster('rat', { s: G.B.L });
  step(dt);
}
const scenarios = {
  fatalLeak() {
    lastEnemy(1, 0);
    equal(G.lives, 0);
    equal(G.phase, 'defeat');
    equal(!!G.advance, false);
  },
  timeoutLeak() {
    lastEnemy(1, 40);
    equal(G.phase, 'defeat');
  },
  surviveLeak() {
    lastEnemy(2, 0);
    equal(G.lives, 1);
    equal(G.phase, 'clear');
    equal(G.advance, true);
  },
  overlap() {
    UI.setManual(true);
    const first = G.waveResults[0], second = G.waveResults[1];
    equal(G.mons.every(m => m.wave === first), true);
    G.nextIn = 0;
    step(dt);
    G.queue = [{ t: 0, type: 'rat', hpMul: 1 }];
    const gold = G.gold;
    step(dt);
    equal(G.gold - gold, 33);
    equal(G.press, 1);
    equal(first.closed, true);
    equal(G.mons.at(-1).wave, first);
    key(' ');
    step(.05);
    equal(G.k, 2);
    G.queue = [{ t: 0, type: 'slime', hpMul: 1 }];
    step(dt);
    const slime = G.mons.at(-1);
    equal(slime.wave, second);
    hitMonster(slime, 1000, 'magic', 0, 0, null);
    const children = G.mons.filter(m => m.type === 'slimelet');
    equal(children.length, 2);
    equal(children.every(m => m.wave === second), true);
    for (const m of G.mons) if (m.wave === first) m.s = G.B.L;
    step(dt);
    equal(first.leaks, 5);
    equal(second.leaks, 0);
    equal(G.press, .9);
    equal(first.settled, true);
    equal(second.settled, false);
    for (const m of children) hitMonster(m, 1000, 'magic', 0, 0, null);
    step(dt);
    equal(second.settled, true);
    equal(G.press, .9 * 1.17);
    step(dt);
    equal(G.press, .9 * 1.17);
  },
  pressureThresholds() {
    quietBattle();
    const cases = [
      // leaks, lives, starting pressure, expected pressure
      [0, 20, 1, 1.17], [1, 20, 1, 1], [2, 20, 1, 1],
      [3, 20, 1, .9], [5, 20, 1, .9], [6, 20, 1, .8],
      [0, 6, 1, 1.17 * .9], [0, 20, 2.1, 2.2], [6, 6, .61, .6]
    ];
    for (const [leaks, lives, start, expected] of cases) {
      Object.assign(G.waveResults[0], { closed: true, settled: false, leaks });
      G.lives = lives;
      G.press = start;
      step(dt);
      equal(G.press, expected);
    }
  },
  bossReinforcements() {
    quietBattle();
    G.k = 4;
    G.nextIn = 0;
    step(dt);
    equal(G.k, 5);
    G.queue = [{ t: 0, type: 'giant', hpMul: 1 }];
    G.trickle = 0;
    step(dt);
    const bossWave = G.waveResults[4];
    equal(G.queue.length > 0, true);
    equal(bossWave.closed, false);
    for (let i = 0; i < 80; i++) step(dt);
    equal(G.mons.length > 1, true);
    equal(G.mons.every(m => m.wave === bossWave), true);
    equal(G.phase, 'play');
  },
  clearTimeout() {
    quietBattle();
    G.k = 5;
    G.bossWave = true;
    G.clearT = 39;
    const wave = G.waveResults[4];
    wave.closed = true;
    const m = spawnMonster('rat', { wave });
    step(dt);
    equal(wave.settled, false);
    equal(G.phase, 'play');
    G.clearT = 40;
    step(dt);
    equal(wave.settled, true);
    equal(G.phase, 'clear');
    m.s = G.B.L;
    step(dt);
    equal(G.lives, G.maxLives);
    equal(wave.leaks, 0);
  },
  summons() {
    quietBattle();
    const wave = G.waveResults[0];
    const necro = spawnMonster('necro', { wave, s: 10 });
    wave.closed = true;
    necro.vis = true;
    necro.sumT = 0;
    step(dt);
    const raised = G.mons.filter(m => m.type === 'skel');
    equal(raised.length, 2);
    equal(raised.every(m => m.wave === wave), true);
    hitMonster(necro, 1000, 'magic', 0, 0, null);
    step(dt);
    equal(wave.settled, false);
  },
  boardChange() {
    const previous = G.B;
    UI.gp.sel = previous.pads.length - 1;
    UI.gp.active = true;
    setPhase('clear');
    for (let i = 0; i < 600 && G.phase !== 'play'; i++) step(dt);
    equal(G.phase, 'play');
    equal(G.B !== previous, true);
    equal(UI.gp.sel, -1);
    equal(UI.gp.active, false);
    Object.defineProperty(navigator, 'getGamepads', { value: () => [
      { connected: true, axes: [0, 0], buttons: [{ pressed: true }] }
    ] });
    step(dt);
    equal(UI.menu.pad, G.B.pads[0]);
    equal(UI.gp.active, true);
  },
  shortcuts() {
    const pad = G.B.pads[0];
    UI.menu = { pad, tower: null, focus: 0, t: 1 };
    for (const modifier of ['ctrlKey', 'metaKey', 'altKey']) {
      for (const k of ['c', 'p', '1', 'Tab']) equal(key(k, { [modifier]: true }), false);
      equal(UI.manual, false);
      equal(G.paused, false);
      equal(G.speed, 1);
      equal(pad.tower, null);
    }
    const labels = [];
    const drawText = PX.text;
    PX.text = function(ctx, label, ...args) {
      labels.push(label);
      return drawText.call(this, ctx, label, ...args);
    };
    UI.draw();
    equal(labels.includes('Press 1 to 4 to build.'), true);
    const initial = G.gold;
    equal(key('1'), true);
    equal(pad.tower.kind, 'archer');
    equal(G.gold, initial - pad.tower.def.cost[0]);
    equal(UI.manual, true);
    key('c');
    equal(UI.manual, false);
    key('p');
    equal(G.paused, true);
  },
  gridBounds() {
    for (const world of [false, true]) {
      const units = Array.from({ length: 97 }, (_, i) => ({
        x: (i % 13) - 6.01, z: Math.floor(i / 13) - 3.99, s: i - 48.01
      }));
      const grid = new window.testGrid(units, 1, world);
      // Move across cells, a corner, and both edges of the original bounds.
      for (const i of [0, 31, 32, 63, 64, 96]) {
        Object.assign(units[i], { x: -20, z: 20, s: -70 });
        grid.move(i, units[i]);
      }
      for (const u of units) {
        for (const after of [-1, 0, 30, 31, 32, 63, 95, 96]) {
          const found = grid.near(u, after);
          equal(found.every((i, k) => i > after && (!k || found[k - 1] < i)), true);
          for (let i = after + 1; i < units.length; i++) {
            const v = units[i];
            const distance = world ? Math.hypot(u.x - v.x, u.z - v.z) : Math.abs(u.s - v.s);
            if (distance <= 1) equal(found.includes(i), true);
          }
        }
      }
    }
  },
  crowd() {
    quietBattle();
    window.__cw.build(0, 'guard', 0);
    for (let i = 0; i < 90; i++) step(dt);
    equal(G.men.length > 0, true);
    const types = ['rat', 'knight', 'toad', 'giant', 'spider', 'wraith', 'bat'];
    for (let i = 0; i < 84; i++) {
      spawnMonster(types[i % types.length], {
        s: 4 + (i % 14) * 2.7 + i * .002,
        lat: (i % 5 - 2) * .19,
        radMul: i % 9 === 0 ? 1.6 : 1
      });
    }
    for (let i = 0; i < 180; i++) step(dt);
    tick(dt, true);
    equal(G.mons.length > 0, true);
    return [G.mons, G.men].map(units => units.map(u => [u.x, u.z, u.hp, u.s, u.lat]));
  }
};
