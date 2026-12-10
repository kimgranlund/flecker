import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';

const instrument = readFileSync(new URL('./instrument.js', import.meta.url), 'utf8');

async function open(page: Page): Promise<void> {
  await page.addInitScript({ content: instrument });
  await page.goto('/e2e/fixtures/adapters.html');
  await page.waitForFunction(() => (window as unknown as { __loaded?: boolean }).__loaded === true);
}

interface PlayerLike {
  state: string;
  tier: string;
  params: { get(path: string): unknown };
  on(event: string, cb: (v: unknown) => void): () => void;
}
// The fixture page's globals.
interface Globals {
  testScene(count: number): unknown;
  pp: { defineScene(input: object): unknown };
  mount(
    el: HTMLElement | null,
    scene: unknown,
    options: object,
  ): { player: PlayerLike; canvas: HTMLCanvasElement; unmount(): void };
}
type El = HTMLElement & { player: PlayerLike | null; scene: unknown };

const live = (page: Page) =>
  page.evaluate(() => (window as unknown as { __stats: { live: number } }).__stats.live);

test.describe('@flecker/vanilla (FR-080)', () => {
  test('mount fills the element, reaches ready, and unmount leaves nothing behind', async ({
    page,
  }) => {
    await open(page);
    const before = await live(page);
    const out = await page.evaluate(async () => {
      const w = window as unknown as Globals;
      const host = document.getElementById('host') as HTMLElement;
      const m = w.mount(host, w.testScene(500), { reveal: false });
      const t = await new Promise((r) => m.player.on('ready', r));
      const box = m.canvas.getBoundingClientRect();
      const mounted = {
        ready: typeof t,
        inHost: m.canvas.parentElement === host,
        position: host.style.position,
        size: [box.width, box.height],
        state: m.player.state,
      };
      m.unmount();
      m.unmount();
      return {
        mounted,
        after: {
          children: host.children.length,
          position: host.style.position,
          state: m.player.state,
        },
      };
    });
    expect(out.mounted).toEqual({
      ready: 'number',
      inHost: true,
      position: 'relative',
      size: [300, 200],
      state: 'running',
    });
    expect(out.after).toEqual({ children: 0, position: '', state: 'destroyed' });
    expect(await live(page)).toBe(before);
  });

  test('a missing element never throws', async ({ page }) => {
    await open(page);
    const state = await page.evaluate(() => {
      const w = window as unknown as Globals;
      const m = w.mount(null, w.pp.defineScene({}), { reveal: false });
      m.unmount();
      return m.player.state;
    });
    expect(state).toBe('destroyed');
  });
});

test.describe('@flecker/element (FR-081)', () => {
  test('loads a JSON scene with a custom plugin, a preset and param attributes', async ({
    page,
  }) => {
    await open(page);
    const out = await page.evaluate(async () => {
      const el = document.createElement('flecker-player') as El;
      const events: string[] = [];
      for (const type of ['flecker-ready', 'flecker-error', 'flecker-tier'])
        el.addEventListener(type, (e) =>
          events.push(
            `${type}:${JSON.stringify((e as CustomEvent).detail?.path ?? typeof (e as CustomEvent).detail)}`,
          ),
        );
      el.setAttribute('src', '/e2e/fixtures/data/scene.json');
      el.setAttribute('preset', '/e2e/fixtures/data/preset.json');
      el.setAttribute('tier', 'low');
      el.setAttribute('param-passes.0.look.size', '5');
      document.body.append(el);
      await new Promise((r) => el.addEventListener('flecker-ready', r, { once: true }));
      const p = el.player as PlayerLike;
      await new Promise((r) => {
        const check = () =>
          p.params.get('passes.0.look.color') === '#0000ff' ? r(0) : setTimeout(check, 20);
        check();
      });
      el.setAttribute('param-passes.0.look.size', '7');
      await new Promise((r) => setTimeout(r, 50));
      return {
        events,
        tier: p.tier,
        size: p.params.get('passes.0.look.size'),
        color: p.params.get('passes.0.look.color'),
        canvas: el.shadowRoot?.querySelector('canvas')?.getBoundingClientRect().width,
      };
    });
    expect(out).toEqual({
      events: ['flecker-tier:"string"', 'flecker-ready:"number"'],
      tier: 'low',
      size: 7,
      color: '#0000ff',
      canvas: 300,
    });
  });

  test('a bad src is a flecker-error; removing the element destroys the player', async ({
    page,
  }) => {
    await open(page);
    const before = await live(page);
    const out = await page.evaluate(async () => {
      const el = document.createElement('flecker-player') as El;
      const errors: string[] = [];
      el.addEventListener('flecker-error', (e) => errors.push((e as CustomEvent).detail.path));
      el.setAttribute('src', '/e2e/fixtures/data/missing.json');
      document.body.append(el);
      await new Promise((r) => setTimeout(r, 300));
      const w = window as unknown as Globals;
      el.scene = w.testScene(200);
      await new Promise((r) => el.addEventListener('flecker-ready', r, { once: true }));
      const p = el.player as PlayerLike;
      el.remove();
      return { errors, state: p.state, player: el.player };
    });
    expect(out).toEqual({ errors: ['src'], state: 'destroyed', player: null });
    expect(await live(page)).toBe(before);
  });
});
