import { expect, type Page, test } from '@playwright/test';
import { log, open, player, ready, waitFrames } from './helpers.js';

// M8 tasks 4 and 5: @flecker/devtools on the reference scene. The Params panel edits every param
// live with no errors (FR-090); presets export, load and reset (FR-092); the Timeline panel
// plays and seeks; the Graph, Perf and GLSL panels show the passes, GPU time and generated
// shaders (FR-091); detach leaves nothing behind.

async function attach(page: Page): Promise<void> {
  await page.evaluate(async () => {
    // URLs the test server serves, not module paths TypeScript resolves.
    const scenes = '/scenes/reference-hero.ts';
    const tools = '/packages/devtools/dist/index.js';
    const { default: scene } = await import(scenes);
    const w = window as unknown as {
      mountScene: (s: unknown, o: unknown) => void;
      player: unknown;
      devtools: unknown;
    };
    w.mountScene(scene, { tier: 'low' });
    const { attachDevtools } = await import(tools);
    w.devtools = attachDevtools(w.player);
  });
  await ready(page);
  await page.waitForFunction(
    () =>
      (document.querySelector('[data-flecker-devtools]')?.shadowRoot?.querySelectorAll('.param')
        .length ?? 0) > 0,
  );
}

/** Run `body` with `root` bound to the overlay's shadow root. */
const inRoot = <T>(page: Page, body: string) =>
  page.evaluate(
    `(() => { const root = document.querySelector('[data-flecker-devtools]').shadowRoot; ${body} })()`,
  ) as Promise<T>;

// Give one param's control a new value, the way a person would, and say what was done.
const EDIT = `(path) => {
  const label = root.querySelector('.param[data-path="' + path + '"]');
  if (!label) return 'missing';
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  const type = label.dataset.type;
  const inputs = [...label.querySelectorAll('input, select')];
  const range = inputs.find((i) => i.type === 'range');
  if (range) {
    const min = Number(range.min), max = Number(range.max);
    const v = min + (max - min) * 0.29;
    range.value = String(type === 'int' || type === 'count' ? Math.round(v) : v);
    fire(range, 'input');
    return 'range';
  }
  const first = inputs[0];
  if (!first) return 'readonly';
  if (first.type === 'number') {
    for (const f of inputs) {
      const v = Number(f.value);
      f.value = String(type === 'int' || type === 'count' ? Math.max(1, Math.round(v * 0.8)) : v * 0.7 + 0.13);
      fire(f, 'change');
    }
    return 'number';
  }
  if (first.type === 'color') { first.value = first.value === '#336699' ? '#993366' : '#336699'; fire(first, 'input'); return 'color'; }
  if (first.type === 'checkbox') { first.checked = !first.checked; fire(first, 'change'); return 'bool'; }
  if (first.tagName === 'SELECT') { first.selectedIndex = (first.selectedIndex + 1) % first.options.length; fire(first, 'change'); return 'enum'; }
  if (first.type === 'text') { first.value = first.value + ' '; fire(first, 'change'); return 'text'; }
  return 'other';
}`;

test.describe('M8 devtools', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await attach(page);
  });

  test('the Params panel shows every visible param and edits each one live (FR-090)', async ({
    page,
  }) => {
    const shown = await inRoot<string[]>(
      page,
      `return [...root.querySelectorAll('.param[data-path]')].map((l) => l.dataset.path);`,
    );
    const visible = await player<string[]>(
      page,
      'p.debug.inspect().params.filter((x) => !x.param.hidden).map((x) => x.path)',
    );
    expect(shown.sort()).toEqual([...visible].sort());
    expect(shown.length).toBeGreaterThan(20);

    const before = await player<Record<string, string>>(
      page,
      `Object.fromEntries(${JSON.stringify(shown)}.map((k) => [k, JSON.stringify(p.params.get(k))]))`,
    );
    // Edit every control in one go, counting the compiles that become current.
    const kinds = await inRoot<Record<string, number>>(
      page,
      `const edit = ${EDIT}; const kinds = {};
       window.__scenes = 0; window.player.on('scene', () => { window.__scenes++; window.__sceneAt = performance.now(); });
       for (const path of ${JSON.stringify(shown)}) { const k = edit(path); kinds[k] = (kinds[k] ?? 0) + 1; }
       return kinds;`,
    );
    expect(kinds.missing).toBeUndefined();
    // Structural edits rebuild in the background: wait until a rebuild has landed and none
    // has for half a second, then the scene keeps drawing with no errors.
    await page.waitForFunction(
      () => {
        const w = window as unknown as { __scenes: number; __sceneAt: number };
        return w.__scenes > 0 && performance.now() - w.__sceneAt > 500;
      },
      undefined,
      { timeout: 20_000 },
    );
    await waitFrames(page, 3);
    expect((await log(page)).errors).toEqual([]);

    const after = await player<Record<string, string>>(
      page,
      `Object.fromEntries(${JSON.stringify(shown)}.map((k) => [k, JSON.stringify(p.params.get(k))]))`,
    );
    const edited = shown.filter((k) => after[k] !== before[k]);
    // Every editable param took its new value (refs are shown read-only).
    expect(edited.length).toBe(shown.length - (kinds.readonly ?? 0));
    // The panel still has a control for each param after the rebuilds.
    const again = await inRoot<number>(
      page,
      `return root.querySelectorAll('.param[data-path]').length;`,
    );
    expect(again).toBe(shown.length);
  });

  test('a value set from a script shows in its control', async ({ page }) => {
    const path = await inRoot<string>(
      page,
      `return root.querySelector('.param[data-type="color"]').dataset.path;`,
    );
    await player(page, `p.params.set(${JSON.stringify(path)}, '#123456')`);
    const shown = await inRoot<string>(
      page,
      `return root.querySelector('.param[data-path="${path}"] input[type=color]').value;`,
    );
    expect(shown).toBe('#123456');
  });

  test('presets export, load back and reset (FR-092)', async ({ page }) => {
    await inRoot(page, `root.querySelector('[data-tab=presets]').click();`);
    expect(
      await inRoot<boolean>(page, `return !!root.querySelector('[data-panel=presets]');`),
    ).toBe(true);
    const path = await player<string>(
      page,
      `p.debug.inspect().params.find((x) => x.param.type === 'color' && !x.structural).path`,
    );
    const authored = await player<string>(page, `p.params.get(${JSON.stringify(path)})`);
    expect(
      await inRoot<string>(page, `return root.querySelector('[data-out=changed]').textContent;`),
    ).toBe('As the scene sets them');

    // Change a param, export, change it again, then load the export back.
    await player(page, `p.params.set(${JSON.stringify(path)}, '#204060')`);
    const exported = await inRoot<string>(
      page,
      `root.querySelector('[data-action=export]').click(); return root.querySelector('[data-out=preset]').value;`,
    );
    expect(JSON.parse(exported)).toEqual(await player(page, 'p.params.toJSON()'));
    await player(page, `p.params.set(${JSON.stringify(path)}, '#ffffff')`);
    await inRoot(page, `root.querySelector('[data-action=load]').click();`);
    expect(await player(page, `p.params.get(${JSON.stringify(path)})`)).toBe('#204060');

    // The changed list names it; Reset puts the scene's own value back.
    const listed = await inRoot<string[]>(
      page,
      `return [...root.querySelectorAll('[data-out=changed] li[data-path]')].map((l) => l.dataset.path);`,
    );
    expect(listed).toEqual([path]);
    await inRoot(page, `root.querySelector('[data-out=changed] li[data-path] button').click();`);
    expect(await player(page, `p.params.get(${JSON.stringify(path)})`)).toEqual(authored);
    expect(
      await inRoot<string>(page, `return root.querySelector('[data-out=changed]').textContent;`),
    ).toBe('As the scene sets them');
    expect((await log(page)).errors).toEqual([]);
  });

  test('the Timeline panel plays, pauses and seeks', async ({ page }) => {
    await inRoot(page, `root.querySelector('[data-tab=timeline]').click();`);
    expect(await player(page, 'p.state')).toBe('running');
    await inRoot(page, `root.querySelector('[data-action=play]').click();`);
    expect(await player(page, 'p.state')).not.toBe('running');
    await inRoot(
      page,
      `const s = root.querySelector('[data-action=seek]'); s.value = '4.5'; s.dispatchEvent(new Event('input'));`,
    );
    expect(await player<number>(page, 'p.clock.elapsed')).toBeCloseTo(4.5, 2);
    await expect
      .poll(() =>
        inRoot<string>(page, `return root.querySelector('[data-out=elapsed]').textContent;`),
      )
      .toBe('4.5 s');
    await inRoot(page, `root.querySelector('[data-action=play]').click();`);
    expect(await player(page, 'p.state')).toBe('running');
    expect((await log(page)).errors).toEqual([]);
  });

  test('detach removes the overlay and its listeners', async ({ page }) => {
    const removed = await page.evaluate(() => {
      const w = window as unknown as { devtools: { detach(): void } };
      w.devtools.detach();
      w.devtools.detach();
      return document.querySelector('[data-flecker-devtools]') === null;
    });
    expect(removed).toBe(true);
    await waitFrames(page, 3);
    expect((await log(page)).errors).toEqual([]);
  });

  test('the Graph panel lists the passes in order with reads, writes and state (FR-091)', async ({
    page,
  }) => {
    await inRoot(page, `root.querySelector('[data-tab=graph]').click();`);
    const shown = await inRoot<{ id: string; kind: string }[]>(
      page,
      `return [...root.querySelectorAll('[data-pass]')].map((l) => ({ id: l.dataset.pass, kind: l.dataset.kind }));`,
    );
    const ir = await player<{ id: string; kind: string }[]>(
      page,
      'p.debug.inspect().ir.passes.map((x) => ({ id: x.id, kind: x.kind }))',
    );
    expect(shown).toEqual(ir);
    expect(shown.map((x) => x.kind)).toContain('simulate');
    // Each simulation says whether it stepped on the last frame.
    await expect
      .poll(() =>
        inRoot<string[]>(
          page,
          `return [...root.querySelectorAll('[data-kind=simulate] [data-out=awake]')].map((b) => b.textContent);`,
        ),
      )
      .toEqual(expect.arrayContaining([expect.stringMatching(/^(awake|asleep)$/)]));
    const targets = await inRoot<number>(
      page,
      `return root.querySelectorAll('[data-target]').length;`,
    );
    expect(targets).toBe(await player<number>(page, 'p.debug.inspect().ir.targets.length'));
  });

  test('the Perf panel shows the frame rate and, where the GPU allows, time per pass (FR-091)', async ({
    page,
  }, info) => {
    await inRoot(page, `root.querySelector('[data-tab=perf]').click();`);
    await expect
      .poll(() => inRoot<string>(page, `return root.querySelector('[data-out=fps]').textContent;`))
      .toMatch(/^\d+(\.\d+)?$/);
    expect(
      await inRoot<string>(page, `return root.querySelector('[data-out=tier]').textContent;`),
    ).toBe('low');
    await inRoot(page, `root.querySelector('[data-action=timing]').click();`);
    const on = await inRoot<boolean>(
      page,
      `return root.querySelector('[data-action=timing]').checked;`,
    );
    if (info.project.name === 'chromium-gpu') expect(on).toBe(true);
    if (on) {
      // Real timer queries: a row per timed pass, with milliseconds.
      await expect
        .poll(
          () => inRoot<number>(page, `return root.querySelectorAll('tbody [data-pass]').length;`),
          {
            timeout: 10_000,
          },
        )
        .toBeGreaterThan(0);
      const total = await inRoot<string>(
        page,
        `return root.querySelector('[data-out=gpu-total]').textContent;`,
      );
      expect(Number(total)).toBeGreaterThan(0);
      await inRoot(page, `root.querySelector('[data-action=timing]').click();`);
    } else {
      expect(
        await inRoot<string>(page, `return root.querySelector('[data-out=gpu-note]').textContent;`),
      ).toMatch(/not available/);
    }
    expect((await log(page)).errors).toEqual([]);
  });

  test('the GLSL panel shows each program with lines marked by plugin (FR-091)', async ({
    page,
  }) => {
    await inRoot(page, `root.querySelector('[data-tab=glsl]').click();`);
    const programs = await player<
      {
        id: string;
        fragment: string;
        vertex: string;
        map: { start: number; plugin: string; path: string }[];
      }[]
    >(
      page,
      'p.debug.inspect().ir.programs.map((x) => ({ id: x.id, fragment: x.fragment, vertex: x.vertex, map: x.sourceMap.map((e) => ({ start: e.start, plugin: e.plugin, path: e.path })) }))',
    );
    const options = await inRoot<string[]>(
      page,
      `return [...root.querySelectorAll('[data-action=program] option')].map((o) => o.value);`,
    );
    expect(options).toEqual(programs.map((x) => x.id));
    // The fragment shader of a program with plugin code in it.
    const target = programs.find((x) => x.map.length > 0);
    expect(target).toBeDefined();
    const t = target as (typeof programs)[number];
    const shown = await inRoot<{
      lines: number;
      uses: { plugin: string; path: string }[];
      text: string;
    }>(
      page,
      `const s = root.querySelector('[data-action=program]'); s.value = ${JSON.stringify(t.id)};
       s.dispatchEvent(new Event('change'));
       root.querySelector('[data-stage=fragment]').click();
       const pre = root.querySelector('[data-out=glsl]');
       return { lines: pre.querySelectorAll('.line').length,
         uses: [...pre.querySelectorAll('.use')].map((u) => ({ plugin: u.dataset.plugin, path: u.dataset.path })),
         text: [...pre.querySelectorAll('.line')].map((l) => l.lastChild.textContent).join('') };`,
    );
    expect(shown.lines).toBe(t.fragment.split('\n').length);
    expect(shown.text).toBe(`${t.fragment}\n`);
    expect(shown.uses).toEqual(t.map.map((e) => ({ plugin: e.plugin, path: e.path })));
    // A marked line sits inside its plugin's range.
    const first = t.map[0] as { start: number; plugin: string };
    expect(
      await inRoot<string>(
        page,
        `return root.querySelector('[data-out=glsl] .line[data-line="${first.start}"]').dataset.plugin;`,
      ),
    ).toBeTruthy();
    const vertex = await inRoot<number>(
      page,
      `root.querySelector('[data-stage=vertex]').click(); return root.querySelectorAll('[data-out=glsl] .line').length;`,
    );
    expect(vertex).toBe(t.vertex.split('\n').length);
  });
});

test('the GLSL panel marks the plugin whose shader failed to compile (FR-091, NFR-053)', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(async () => {
    const tools = '/packages/devtools/dist/index.js';
    const { attachDevtools } = await import(tools);
    const w = window as unknown as {
      pp: unknown;
      layers: unknown;
      player: unknown;
      mountScene: (s: unknown, o: unknown) => void;
      devtools: unknown;
    };
    const scene = new Function(
      'pp',
      'L',
      'return pp.defineScene({ passes: [pp.screen(L.fill(), L.broken()), pp.screen(L.fill({ color: "#00ff00" }))] })',
    )(w.pp, w.layers);
    w.mountScene(scene, { reveal: false });
    w.devtools = attachDevtools(w.player, { panel: 'glsl' });
  });
  await ready(page);
  expect((await log(page)).errors[0]?.path).toBe('passes.0.layers.1');
  const marked = await inRoot<{ path: string; text: string; lines: number }[]>(
    page,
    `const s = root.querySelector('[data-action=program]');
     const failed = [...s.options].find((o) => o.textContent.startsWith('passes.0 '));
     s.value = failed.value; s.dispatchEvent(new Event('change'));
     return [...root.querySelectorAll('[data-out=glsl] .use[data-error]')].map((u) => ({
       path: u.dataset.path, text: u.textContent,
       lines: root.querySelectorAll('[data-out=glsl] .line[data-error][data-path="' + u.dataset.path + '"]').length }));`,
  );
  expect(marked).toHaveLength(1);
  expect(marked[0]?.path).toBe('passes.0.layers.1');
  expect(marked[0]?.text).toMatch(/demo\/broken, line 3: /);
  expect(marked[0]?.lines).toBeGreaterThan(0);
  // The status line shows it too.
  expect(
    await inRoot<string>(page, `return root.querySelector('[data-out=status]').textContent;`),
  ).toMatch(/^passes\.0\.layers\.1: /);
});

test('the gallery adds devtools with ?devtools, and the panels follow scene swaps (FR-090, FR-091)', async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const loaded: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/packages/devtools/')) loaded.push(r.url());
  });
  // Without the flag the page never loads devtools.
  await page.goto('/examples/m7/#galaxy');
  await expect(page.locator('#log')).toContainText('ready at');
  expect(await page.locator('[data-flecker-devtools]').count()).toBe(0);
  expect(loaded).toEqual([]);

  await page.goto('/examples/m7/?devtools#galaxy');
  await expect(page.locator('#log')).toContainText('ready at');
  const host = page.locator('[data-flecker-devtools]');
  await expect(host).toHaveCount(1);
  // Collapsed to its tab bar on phones, open on wide screens.
  const phone = info.project.name === 'webkit-iphone';
  const collapsed = () =>
    inRoot<boolean>(page, `return root.querySelector('.shell').hasAttribute('data-collapsed');`);
  expect(await collapsed()).toBe(phone);
  if (phone) await inRoot(page, `root.querySelector('.fold').click();`);
  const paths = () =>
    inRoot<string[]>(
      page,
      `return [...root.querySelectorAll('.param[data-path]')].map((l) => l.dataset.path);`,
    );
  const galaxy = await paths();
  expect(galaxy.length).toBeGreaterThan(0);

  // Swap scenes: the Params panel rebuilds for the new one.
  await page.locator('#next').click();
  await expect(page.locator('#log')).toContainText('swapped to showcase/currents');
  await expect.poll(async () => (await paths()).join()).not.toBe(galaxy.join());
  const visible = await page.evaluate(() =>
    (
      window as unknown as {
        player: {
          debug: { inspect(): { params: { path: string; param: { hidden?: boolean } }[] } };
        };
      }
    ).player.debug
      .inspect()
      .params.filter((x) => !x.param.hidden)
      .map((x) => x.path),
  );
  expect((await paths()).sort()).toEqual(visible.sort());
  // The Graph panel shows the new scene's passes.
  await inRoot(page, `root.querySelector('[data-tab=graph]').click();`);
  expect(await inRoot<number>(page, `return root.querySelectorAll('[data-pass]').length;`)).toBe(
    await page.evaluate(
      () =>
        (
          window as unknown as { player: { debug: { inspect(): { ir: { passes: unknown[] } } } } }
        ).player.debug.inspect().ir.passes.length,
    ),
  );
  expect(errors).toEqual([]);
});
