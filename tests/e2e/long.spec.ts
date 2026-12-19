import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Critère d'acceptation de l'étape 1 : son et image synchronisés après 5 minutes de boucle,
 * vitesse changée en pleine lecture. En temps réel (≈ 5 min). Lancer avec : npm run e2e:long
 */
test('@long son et image synchronisés pendant 5 minutes de boucle en temps réel', async ({ page }) => {
  test.setTimeout(420_000);
  await page.goto('/?test&song=au-clair-de-la-lune');
  await page.getByTestId('start').click();
  await page.waitForFunction(() => (window as any).__piano?.transport, null, { timeout: 30_000 });

  await page.evaluate(() => {
    const w = window as any;
    const eng = w.__piano.engine;
    const sched = new Map<string, { on: number; off: number; midi: number }>();
    const stats = { late: 0, maxLateMs: 0, frames: 0, mismatches: 0, examples: [] as unknown[] };
    w.__sync = { sched, stats };
    const on = eng.noteOn.bind(eng);
    eng.noteOn = (id: string, midi: number, when: number, v: number) => {
      const now = eng.ctx.currentTime;
      if (when < now) {
        stats.late++;
        stats.maxLateMs = Math.max(stats.maxLateMs, (now - when) * 1000);
      }
      sched.set(id, { on: when, off: Infinity, midi });
      on(id, midi, when, v);
    };
    const off = eng.noteOff.bind(eng);
    eng.noteOff = (id: string, when: number) => {
      const s = sched.get(id);
      if (s) s.off = when;
      off(id, when);
    };
    const cancel = eng.cancel.bind(eng);
    eng.cancel = (id: string) => {
      const s = sched.get(id);
      if (s && s.on > eng.ctx.currentTime) sched.delete(id);
      cancel(id);
    };
    const check = () => {
      const f = w.__piano.lastFrame;
      if (w.__piano.transport.playing) {
        stats.frames++;
        const d = f.displayTime;
        const expected = new Set<number>();
        let nearEdge = false;
        for (const s of sched.values()) {
          if (Math.abs(d - s.on) < 0.004 || Math.abs(d - s.off) < 0.004) nearEdge = true;
          if (s.on <= d && d < s.off) expected.add(s.midi);
        }
        const lit = new Set<number>(f.lit);
        const same = expected.size === lit.size && [...expected].every((m) => lit.has(m));
        if (!same && !nearEdge) {
          stats.mismatches++;
          if (stats.examples.length < 5) stats.examples.push({ d, expected: [...expected], lit: [...lit] });
        }
      }
      requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });

  await page.getByTestId('phrase-0').click();
  const speeds = ['Tortue', 'Vraie vitesse', 'Lapin', 'Tortue', 'Vraie vitesse'];
  const start = Date.now();
  let i = 0;
  while (Date.now() - start < 300_000) {
    await page.waitForTimeout(37_000);
    await page.getByRole('button', { name: new RegExp(`^${speeds[i++ % speeds.length]}`) }).click();
    await page.getByTestId('faster').click();
  }
  const stats = await page.evaluate(() => (window as any).__sync.stats);
  const passes = await page.evaluate(() => {
    const tr = (window as any).__piano.transport;
    return tr.segmentAt(tr.now())?.pass ?? -1;
  });
  console.log('Temps réel 5 min :', JSON.stringify({ ...stats, passes }));
  expect(passes).toBeGreaterThan(5);
  expect(stats.frames).toBeGreaterThan(5000);
  expect(stats.late).toBe(0);
  expect(stats.mismatches).toBe(0);
});
