import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    __piano: any;
    __pianoLib: any;
  }
}

async function start(page: Page) {
  await page.goto('/?test&song=au-clair-de-la-lune');
  await page.getByTestId('start').click();
  await page.waitForFunction(() => window.__piano?.transport && window.__pianoLib, null, { timeout: 30_000 });
  await expect(page.getByTestId('start')).toHaveCount(0);
}

test('premier son : lancer, jouer, la musique avance', async ({ page }) => {
  await start(page);
  await page.getByTestId('play').click();
  await page.waitForTimeout(1500);
  const u = await page.evaluate(() => window.__piano.transport.now());
  expect(u).toBeGreaterThan(1);
  expect(await page.getByTestId('play').getAttribute('aria-label')).toBe('Pause');
});

test('changer la vitesse en pleine lecture : pas de saut, pas de coupure', async ({ page }) => {
  await start(page);
  await page.getByTestId('play').click();
  await page.waitForTimeout(2500);
  // Relevés de position autour du changement de vitesse.
  const samples = await page.evaluate(async () => {
    const tr = window.__piano.transport;
    const out: { t: number; u: number; speed: number }[] = [];
    const rec = () => out.push({ t: tr.clock(), u: tr.now(), speed: tr.speed });
    for (let i = 0; i < 10; i++) {
      rec();
      await new Promise((r) => setTimeout(r, 30));
    }
    (document.querySelector('[aria-label^="Tortue"]') as HTMLButtonElement).click();
    for (let i = 0; i < 20; i++) {
      rec();
      await new Promise((r) => setTimeout(r, 30));
    }
    return out;
  });
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    const du = b.u - a.u;
    expect(du).toBeGreaterThanOrEqual(0); // jamais de retour en arrière
    // Avance cohérente avec l'une des deux vitesses : pas de saut.
    const maxBps = (96 * Math.max(a.speed, b.speed)) / 60;
    expect(du).toBeLessThanOrEqual((b.t - a.t) * maxBps + 1e-6);
  }
  expect(samples.at(-1)!.speed).toBe(0.5);
  await expect(page.getByTestId('speed')).toHaveText('50 %');
  await page.getByTestId('faster').click();
  await expect(page.getByTestId('speed')).toHaveText('55 %');
});

test('boucler une phrase en un geste, puis Encore !', async ({ page }) => {
  await start(page);
  await page.getByTestId('phrase-1').click();
  await expect(page.getByTestId('play')).toHaveAttribute('aria-label', 'Pause');
  const plan = await page.evaluate(() => window.__piano.transport.plan);
  expect(plan.loop).toEqual({ start: 16, end: 32 });
  await page.getByTestId('encore').click();
  const u = await page.evaluate(() => window.__piano.transport.now());
  expect(u).toBeLessThan(0.5);
  // Tout le morceau : plus de boucle.
  await page.getByTestId('whole').click();
  expect(await page.evaluate(() => window.__piano.transport.plan.loop)).toBeNull();
});

test('boucle personnalisée : glisser de la phrase 1 à la phrase 3', async ({ page }) => {
  await start(page);
  const a = (await page.getByTestId('phrase-0').boundingBox())!;
  const c = (await page.getByTestId('phrase-2').boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2, { steps: 8 });
  await page.mouse.up();
  const plan = await page.evaluate(() => window.__piano.transport.plan);
  expect(plan.loop).toEqual({ start: 0, end: 48 });
});

test('pause au milieu d’une note puis reprise depuis son attaque', async ({ page }) => {
  await start(page);
  await page.getByTestId('play').click();
  // Décompte 4 temps + 4,3 temps : au milieu de la blanche Mi (temps 4 à 6).
  await page.waitForFunction(() => window.__piano.transport.now() > 4 + 4.3);
  await page.getByTestId('play').click();
  const pausedBeat = await page.evaluate(() => window.__piano.transport.now() - 4);
  await page.getByTestId('play').click();
  const plan = await page.evaluate(() => window.__piano.transport.plan);
  // Reprise depuis l'attaque de la note en cours : le Mi (4) ou, si la pause est tombée après, le Ré (6).
  expect(plan.startBeat).toBe(pausedBeat < 6 ? 4 : 6);
  expect(plan.countInBeats).toBe(4);
});

test('le piano tactile joue plusieurs doigts à la fois et ignore la paume', async ({ page }) => {
  await start(page);
  const box = (await page.getByTestId('keyboard').boundingBox())!;
  const y = box.y + box.height - 30; // bas des touches blanches
  const res = await page.evaluate(
    ({ x0, w, y }) => {
      const el = document.querySelector('[data-testid=keyboard]')!;
      const fire = (type: string, id: number, x: number, size = 10) =>
        el.dispatchEvent(
          new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, width: size, height: size, bubbles: true, isPrimary: id === 1 }),
        );
      const step = w / 13;
      for (let i = 0; i < 5; i++) fire('pointerdown', i + 1, x0 + step * (i + 0.5));
      fire('pointerdown', 9, x0 + step * 10.5, 120); // paume
      const downs = window.__piano.inputLog.filter((e: any) => e.type === 'down').length;
      // Glissé du doigt 1 vers la touche voisine.
      fire('pointermove', 1, x0 + step * 5.5);
      for (let i = 0; i < 5; i++) fire('pointerup', i + 1, x0 + step * (i + 0.5));
      fire('pointerup', 9, x0 + step * 10.5, 120);
      return { downs, log: window.__piano.inputLog.map((e: any) => `${e.type}${e.midi}`) };
    },
    { x0: box.x, w: box.width, y },
  );
  expect(res.downs).toBe(5);
  // Glissé : relâche la première touche, enfonce la voisine.
  expect(res.log.slice(5, 7)).toEqual(['up48', 'down57']);
});

test('synchronisation : 5 minutes de boucle rendues hors ligne, attaques à ±5 ms (95 %)', async ({ page }) => {
  test.setTimeout(240_000);
  await start(page);
  const result = await page.evaluate(async () => {
    const { AudioEngine, Transport, Scheduler, makePlan, segmentAt, sortedNotes, song } = window.__pianoLib;
    const SR = 22050;
    const DURATION = 300;
    const off = new OfflineAudioContext(1, SR * (DURATION + 3), SR);
    const eng = new AudioEngine(off);
    window.__piano.engine.shareBuffersWith(eng);
    eng.clickVolume = 0;

    let t = 0;
    const clock = () => t;
    const tr = new Transport(clock, { bpm: song.bpm, startDelay: 0.5 });
    const notes = sortedNotes(song);
    const sch = new Scheduler(tr, eng, { beatsPerBar: 4, notes });
    // Relevé indépendant : chaque note demandée, et chaque annulation.
    const ons = new Map<string, number>();
    const origOn = eng.noteOn.bind(eng);
    eng.noteOn = (id: string, midi: number, when: number, vel: number) => {
      ons.set(id, when);
      origOn(id, midi, when, vel);
    };
    const origCancel = eng.cancel.bind(eng);
    eng.cancel = (id: string) => {
      ons.delete(id);
      origCancel(id);
    };
    const plan = makePlan(song, { phrases: { from: 0, to: 1 } });
    tr.start(plan);
    // Ancrages pour vérifier la position de chaque note.
    const anchors: { t: number; u: number; bps: number }[] = [{ t: 0.5, u: 0, bps: tr.beatsPerSecond }];
    const speeds = [0.5, 1.2, 0.75, 0.25, 1, 0.65, 1.1, 0.9];
    let k = 0;
    let next = 9.3;
    while (t < DURATION) {
      t += 0.013 + ((t * 7919) % 1) * 0.03; // réveils irréguliers
      if (t > next) {
        tr.setSpeed(speeds[k++ % speeds.length]);
        anchors.push({ t, u: tr.uAt(t), bps: tr.beatsPerSecond });
        next += 17 + ((t * 31) % 13);
      }
      sch.tick();
    }
    tr.pause();
    const uAt = (time: number) => {
      let a = anchors[0]!;
      for (const x of anchors) if (x.t <= time) a = x;
      return a.u + (time - a.t) * a.bps;
    };
    // 1) Chaque note planifiée correspond exactement à son temps musical.
    let maxBeatErr = 0;
    const expected: number[] = [];
    for (const [id, when] of ons) {
      if (when > DURATION) continue;
      const idx = Number(id.split(':')[1]);
      const seg = segmentAt(plan, uAt(when) + 1e-7);
      const beat = seg.mStart + (uAt(when) - seg.uStart);
      maxBeatErr = Math.max(maxBeatErr, Math.abs(beat - notes[idx].start));
      expected.push(when);
    }
    expected.sort((a, b) => a - b);

    // 2) Le son réel : rendu, puis détection des attaques.
    const buf = await off.startRendering();
    const x = buf.getChannelData(0);
    const hop = Math.round(SR * 0.0005);
    const win = Math.round(SR * 0.002);
    const energy: number[] = [];
    for (let i = 0; i + win < x.length; i += hop) {
      let s = 0;
      for (let j = i; j < i + win; j++) s += x[j]! * x[j]!;
      energy.push(s / win);
    }
    const eAt = (time: number) => energy[Math.max(0, Math.min(energy.length - 1, Math.round((time * SR) / hop)))]!;
    let maxErrMs = 0;
    let sumErr = 0;
    let missing = 0;
    const missingInfo: unknown[] = [];
    const errs: number[] = [];
    for (const te of expected) {
      // Niveau juste avant la note, puis premier instant où l'énergie double franchement : c'est l'attaque.
      let before = 0;
      for (let dt = -0.012; dt <= -0.002; dt += 0.0005) before = Math.max(before, eAt(te + dt));
      const th = before * 2 + 1e-6;
      let found: number | null = null;
      for (let dt = -0.01; dt <= 0.02; dt += 0.0005) {
        if (eAt(te + dt) > th) {
          found = te + dt;
          break;
        }
      }
      if (found === null) {
        missing++;
        if (missingInfo.length < 8) missingInfo.push({ te: +te.toFixed(3), before: before.toExponential(2) });
        continue;
      }
      const err = (found - te) * 1000;
      errs.push(err);
      maxErrMs = Math.max(maxErrMs, Math.abs(err));
      sumErr += err;
    }
    errs.sort((a, b) => a - b);
    const p95 = errs[Math.floor(errs.length * 0.95)];
    return { notes: expected.length, maxBeatErr, maxErrMs, meanErrMs: sumErr / errs.length, p95, minErrMs: errs[0], missing, missingInfo, speedChanges: k };
  });
  console.log('Synchronisation hors ligne :', JSON.stringify(result));
  expect(result.notes).toBeGreaterThan(200);
  expect(result.speedChanges).toBeGreaterThan(8);
  expect(result.maxBeatErr).toBeLessThan(1e-6);
  expect(result.missing).toBe(0);
  // Attaque détectée (montée d'énergie) : décalage moyen ≤ 3 ms, 95 % des notes ≤ 5 ms, aucune au-delà de 10 ms.
  expect(Math.abs(result.meanErrMs)).toBeLessThanOrEqual(3);
  expect(result.p95).toBeLessThanOrEqual(5);
  expect(result.maxErrMs).toBeLessThanOrEqual(10);
});

test('le son de chaque note commence à l’heure exacte (±1,5 ms)', async ({ page }) => {
  await start(page);
  const starts = await page.evaluate(async () => {
    const { AudioEngine } = window.__pianoLib;
    const SR = 44100;
    const res: number[] = [];
    // Toutes les notes de l'étendue utile, y compris celles jouées par transposition d'un échantillon voisin.
    for (let midi = 48; midi <= 84; midi++) {
      const off = new OfflineAudioContext(1, SR, SR);
      const eng = new AudioEngine(off);
      window.__piano.engine.shareBuffersWith(eng);
      eng.noteOn('a', midi, 0.5, 0.8);
      const x = (await off.startRendering()).getChannelData(0);
      let peak = 0;
      for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]!));
      let first = -1;
      for (let i = 0; i < x.length; i++) {
        if (Math.abs(x[i]!) > peak * 0.01) {
          first = i;
          break;
        }
      }
      res.push((first / SR - 0.5) * 1000);
    }
    return res;
  });
  console.log('Début du son (ms) :', starts.map((m) => m.toFixed(2)).join(' '));
  // Le moteur garde volontairement 1 ms avant l'attaque détectée (pour ne pas couper le marteau).
  for (const ms of starts) expect(Math.abs(ms)).toBeLessThanOrEqual(1.5);
});
