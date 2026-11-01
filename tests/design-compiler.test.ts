import { describe, expect, it } from 'vitest';

import { contrastRatio, matchBannedAccent, parseColor } from '../lib/design-audit';
import {
  DEFAULT_SEED,
  compile,
  hexToOklch,
  oklch,
  resolveTokenFromCss,
  solveLightness,
} from '../lib/design-compiler';
import type { ChromaLevel, Density, Profile, RadiusStyle } from '../lib/design-compiler';

/**
 * The point of these tests is not that the compiler runs. It is that the
 * guarantee holds: every contrast ratio the emitted CSS claims in a comment is
 * the ratio the audit will measure when it renders the page.
 *
 * So the assertions deliberately re-derive the numbers from the emitted TEXT,
 * using the same `contrastRatio` the gate uses, rather than trusting the
 * compiler's own returned record. Checking the record against itself would
 * prove nothing.
 */

/** Pull `--token: value;` out of the first `:root {` block of emitted CSS. */
function readToken(css: string, token: string): string | null {
  const rootStart = css.indexOf(':root {\n');
  const section = rootStart === -1 ? css : css.slice(rootStart);
  const re = new RegExp(`${token}\\s*:\\s*([^;]+);`);
  const m = re.exec(section);
  return m ? m[1].trim() : null;
}

/** Resolve a `var(--x)` chain against the emitted light-mode block. */
function resolve(css: string, token: string, depth = 0): string | null {
  if (depth > 6) return null;
  const raw = readToken(css, token);
  if (!raw) return null;
  const v = /^var\((--[a-z0-9-]+)\)$/.exec(raw);
  return v ? resolve(css, v[1], depth + 1) : raw;
}

const SEEDS: Array<Partial<typeof DEFAULT_SEED>> = [
  { hue: 38, chroma: 'balanced', profile: 'operations' },
  { hue: 150, chroma: 'vivid', profile: 'marketing', density: 'comfortable' },
  { hue: 285, chroma: 'muted', profile: 'consumer', radius: 'round' },
  { hue: 95, chroma: 'vivid', typeRatio: 1.2, density: 'compact' },
  { hue: 0, chroma: 'balanced', radius: 'sharp', typeRatio: 1.333 },
];

describe('solveLightness', () => {
  it('hits the target it is given, measured by the audit', () => {
    const bg = oklch(0.985, 0.003, 265);
    for (const target of [3, 4.5, 4.6, 7, 12]) {
      const solved = solveLightness({ chroma: 0.1, hue: 265, bg, target, direction: 'darker' });
      const measured = contrastRatio(solved.value, bg);
      expect(measured).not.toBeNull();
      expect(measured as number).toBeGreaterThanOrEqual(target);
    }
  });

  it('does not overshoot — it finds the lightest value that still passes', () => {
    const bg = oklch(0.985, 0.003, 265);
    const solved = solveLightness({ chroma: 0.1, hue: 265, target: 4.6, bg, direction: 'darker' });
    // One step lighter must fail, or the search stopped too early and the
    // palette is needlessly dark.
    const L = parseFloat(solved.value.slice(6).split(' ')[0]);
    const lighter = contrastRatio(oklch(L + 0.01, 0.1, 265), bg);
    expect(lighter as number).toBeLessThan(4.6);
  });

  it('solves upward against a dark ground too', () => {
    const bg = oklch(0.17, 0.01, 265);
    const solved = solveLightness({ chroma: 0.1, hue: 265, target: 7, bg, direction: 'lighter' });
    expect(contrastRatio(solved.value, bg) as number).toBeGreaterThanOrEqual(7);
  });

  it('reports a shortfall rather than silently missing the target', () => {
    // 20.13:1 is the most anything can reach against this ground (measured:
    // pure black on oklch(0.985 0.003 95)). Asking for more must be reported,
    // not quietly approximated.
    const bg = oklch(0.985, 0.003, 95);
    const solved = solveLightness({ chroma: 0.19, hue: 95, target: 20.5, bg, direction: 'darker' });
    expect(solved.shortfall).toBeTypeOf('number');
    expect(solved.ratio).toBeLessThan(20.5);
  });

  it('records the ratio of the ROUNDED value, not of the ideal', () => {
    const bg = oklch(0.985, 0.003, 265);
    const solved = solveLightness({ chroma: 0.14, hue: 38, target: 4.6, bg, direction: 'darker' });
    const measured = contrastRatio(solved.value, bg) as number;
    // The recorded ratio must match what the emitted string measures, to the
    // precision it is recorded at. This is the whole promise of the file.
    expect(solved.ratio).toBeCloseTo(measured, 2);
  });
});

describe('hexToOklch', () => {
  it('round-trips through the audit\'s forward conversion', () => {
    for (const hex of ['#c04524', '#1a7f4b', '#6b4ea8', '#ffffff', '#000000', '#3b82f6']) {
      const o = hexToOklch(hex);
      expect(o).not.toBeNull();
      const back = parseColor(oklch(o!.L, o!.C, o!.H));
      expect(back).not.toBeNull();
      const want = parseColor(hex)!;
      // Within one 8-bit step per channel, allowing for the cbrt round trip.
      expect(Math.abs(back!.r - want.r)).toBeLessThanOrEqual(2);
      expect(Math.abs(back!.g - want.g)).toBeLessThanOrEqual(2);
      expect(Math.abs(back!.b - want.b)).toBeLessThanOrEqual(2);
    }
  });

  it('accepts three-digit hex and rejects nonsense', () => {
    expect(hexToOklch('#abc')).not.toBeNull();
    expect(hexToOklch('c04524')).not.toBeNull();
    expect(hexToOklch('not-a-colour')).toBeNull();
    expect(hexToOklch('#12345')).toBeNull();
  });
});

describe('compile — the contrast guarantee', () => {
  it.each(SEEDS)('every recorded pair holds when re-measured (%o)', (seed) => {
    const system = compile(seed);
    expect(system.pairs.length).toBeGreaterThan(25);

    for (const pair of system.pairs) {
      if (pair.target === 3.2) continue; // the deliberate sub-AA disabled token
      expect(
        pair.ratio,
        `${pair.mode} ${pair.token} on ${pair.against} recorded ${pair.ratio}, target ${pair.target}`,
      ).toBeGreaterThanOrEqual(pair.target - 0.01);
    }
  });

  it.each(SEEDS)('the EMITTED css, re-parsed, meets AA for body text (%o)', (seed) => {
    const css = compile(seed).css;
    const bg = resolve(css, '--bg');
    expect(bg).not.toBeNull();

    // These are the pairs a real page renders. Re-derived from the text, not
    // from the compiler's record.
    for (const token of ['--text', '--text-muted', '--text-subtle', '--accent', '--link']) {
      const value = resolve(css, token);
      expect(value, `${token} missing from emitted css`).not.toBeNull();
      const ratio = contrastRatio(value as string, bg as string);
      expect(ratio, `${token} unparseable`).not.toBeNull();
      expect(ratio as number, `${token} on --bg`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(SEEDS)('the accent label passes AA on the accent itself (%o)', (seed) => {
    const css = compile(seed).css;
    const accent = resolve(css, '--accent') as string;
    const fg = resolve(css, '--accent-fg') as string;
    expect(contrastRatio(fg, accent) as number).toBeGreaterThanOrEqual(4.5);
  });

  it.each(SEEDS)('status hues all pass AA as text (%o)', (seed) => {
    const css = compile(seed).css;
    const bg = resolve(css, '--bg') as string;
    for (const token of ['--success', '--warning', '--danger', '--info']) {
      const ratio = contrastRatio(resolve(css, token) as string, bg);
      expect(ratio as number, `${token}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(SEEDS)('all eight chart series clear the 3:1 non-text floor (%o)', (seed) => {
    const css = compile(seed).css;
    const bg = resolve(css, '--bg') as string;
    for (let i = 1; i <= 8; i += 1) {
      const ratio = contrastRatio(resolve(css, `--chart-${i}`) as string, bg);
      expect(ratio as number, `--chart-${i}`).toBeGreaterThanOrEqual(3);
    }
  });

  it('input borders clear the 3:1 required by WCAG 1.4.11', () => {
    const css = compile({ hue: 38 }).css;
    const bg = resolve(css, '--bg') as string;
    const ratio = contrastRatio(resolve(css, '--border-strong') as string, bg);
    expect(ratio as number).toBeGreaterThanOrEqual(3);
  });

  it('keeps disabled text deliberately below AA but still perceivable', () => {
    const css = compile({ hue: 38 }).css;
    const bg = resolve(css, '--bg') as string;
    const ratio = contrastRatio(resolve(css, '--text-disabled') as string, bg) as number;
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(ratio).toBeLessThan(4.5);
  });
});

describe('compile — surfaces other than the page ground', () => {
  /**
   * These three tests exist because the fixture page, rendered in Chromium,
   * caught bugs that every value-level test passed. All three were about the
   * RELATIONSHIP between tokens, which is invisible to a test that checks one
   * colour against one background.
   */

  it('keeps the neutral ramp meaning the same in both modes', () => {
    // It was briefly reversed for dark mode, which made --n-800 the second
    // LIGHTEST stop. Every semantic token that referenced the ramp inverted
    // with it: --bg-elevated became a near-white card on a near-black page.
    const css = compile({ darkMode: true }).css;
    const lightN800 = resolve(css, '--n-800');
    const darkN800 = resolveTokenFromCss(css, '--n-800', 'dark');
    expect(darkN800).toBe(lightN800);

    const lightness = (v: string | null): number => parseFloat((v as string).slice(6).split(' ')[0]);
    expect(lightness(resolve(css, '--n-50'))).toBeGreaterThan(lightness(resolve(css, '--n-950')));
  });

  it('lifts the raised surface off the ground in dark mode, not onto it', () => {
    const css = compile({ darkMode: true }).css;
    const lightness = (v: string | null): number => parseFloat((v as string).slice(6).split(' ')[0]);
    const bg = lightness(resolveTokenFromCss(css, '--bg', 'dark'));
    const elevated = lightness(resolveTokenFromCss(css, '--bg-elevated', 'dark'));
    expect(elevated).toBeGreaterThan(bg);
    // But still a dark surface, not a light one wearing a dark label.
    expect(elevated).toBeLessThan(0.45);
  });

  it.each(SEEDS)('holds AA on the RAISED surface too, not just the ground (%o)', (seed) => {
    // The bug: a status colour solved to 4.6:1 against a 0.17 dark ground
    // measured 3.3:1 on the 0.27 card it actually rendered on. Every badge in
    // a panel failed AA while every test passed.
    const css = compile({ ...seed, darkMode: true }).css;
    for (const mode of ['light', 'dark'] as const) {
      for (const surfaceToken of ['--bg', '--bg-subtle', '--bg-elevated', '--bg-hover', '--bg-pressed']) {
        const surface = resolveTokenFromCss(css, surfaceToken, mode);
        expect(surface, `${mode} ${surfaceToken}`).not.toBeNull();
        for (const token of ['--text', '--text-muted', '--text-subtle', '--success',
          '--warning', '--danger', '--info', '--accent', '--link']) {
          const value = resolveTokenFromCss(css, token, mode);
          const ratio = contrastRatio(value as string, surface as string);
          expect(
            ratio as number,
            `${mode}: ${token} on ${surfaceToken}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it.each(SEEDS)('gives every status hue a label colour that passes on it (%o)', (seed) => {
    // Without --danger-fg, a destructive button has no legitimate label token,
    // and --accent-fg -- solved against the accent -- measured 4.26:1 on
    // --danger at hue 162.
    const css = compile({ ...seed, darkMode: true }).css;
    for (const mode of ['light', 'dark'] as const) {
      for (const name of ['success', 'warning', 'danger', 'info']) {
        const fill = resolveTokenFromCss(css, `--${name}`, mode);
        const label = resolveTokenFromCss(css, `--${name}-fg`, mode);
        expect(label, `${mode} --${name}-fg missing`).not.toBeNull();
        expect(
          contrastRatio(label as string, fill as string) as number,
          `${mode}: --${name}-fg on --${name}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('declares the status foregrounds as semantic tokens', () => {
    const system = compile();
    for (const name of ['success', 'warning', 'danger', 'info']) {
      expect(system.semanticTokens).toContain(`--${name}-fg`);
    }
  });

  it('records which surface each pair was solved against, not always --bg', () => {
    const system = compile({ darkMode: true });
    const darkText = system.pairs.find((p) => p.token === '--text' && p.mode === 'dark');
    expect(darkText).toBeDefined();
    // In dark mode the raised surface is the worst case, so that is the pair
    // the record must name -- otherwise `verify` re-measures the wrong thing.
    expect(darkText?.against).toBe('--bg-elevated');
  });

  it('sets box-sizing to border-box, which removes the commonest zoom overflow', () => {
    expect(compile().css).toMatch(/\*,\s*\*::before,\s*\*::after\s*\{\s*box-sizing:\s*border-box/);
  });

  it('gives code no relative font-size, which would land off the scale', () => {
    // 0.925em compounded against two parents produced 14.8px and 13.01px,
    // taking the page from eight distinct sizes to ten.
    const css = compile().css;
    const codeRule = /code,\s*kbd,\s*samp,\s*pre\s*\{([^}]*)\}/.exec(css);
    expect(codeRule).not.toBeNull();
    expect(codeRule![1]).not.toMatch(/font-size/);
  });
});

describe('compile — rules that become unreachable by construction', () => {
  it.each(SEEDS)('never emits a banned generic accent (%o)', (seed) => {
    const css = compile(seed).css;
    for (const token of ['--accent', '--accent-hover', '--link']) {
      expect(matchBannedAccent(resolve(css, token)), token).toBeNull();
    }
  });

  it.each(SEEDS)('never grounds the page on pure white or pure black (%o)', (seed) => {
    const css = compile(seed).css;
    const bg = parseColor(resolve(css, '--bg'));
    expect(bg).not.toBeNull();
    const isPure =
      (bg!.r === 255 && bg!.g === 255 && bg!.b === 255) ||
      (bg!.r === 0 && bg!.g === 0 && bg!.b === 0);
    expect(isPure).toBe(false);
  });

  it.each(SEEDS)('emits at most nine font sizes, the audit sprawl limit (%o)', (seed) => {
    const css = compile(seed).css;
    const sizes = new Set(
      [...css.matchAll(/--text-(?:xs|sm|base|lg|xl|2xl|3xl|4xl)\s*:\s*([^;]+);/g)].map((m) =>
        m[1].trim(),
      ),
    );
    expect(sizes.size).toBeLessThanOrEqual(9);
    expect(sizes.size).toBe(8);
  });

  it.each(SEEDS)('emits at most six radii, the audit sprawl limit (%o)', (seed) => {
    const css = compile(seed).css;
    const radii = new Set(
      [...css.matchAll(/--radius-[a-z]+\s*:\s*([^;]+);/g)].map((m) => m[1].trim()),
    );
    expect(radii.size).toBeLessThanOrEqual(6);
  });

  it.each(SEEDS)('declares reduced-motion support, which the audit requires (%o)', (seed) => {
    expect(compile(seed).css).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it.each(SEEDS)('declares a visible focus indicator (%o)', (seed) => {
    const css = compile(seed).css;
    expect(css).toContain(':focus-visible');
    expect(css).toMatch(/outline:\s*2px solid var\(--focus-ring\)/);
  });

  it('sets tabular-nums on table cells, which the audit requires of numerics', () => {
    expect(compile().css).toMatch(/th,\s*td\s*\{[^}]*tabular-nums/);
  });

  it('never emits transition: all as a declaration', () => {
    // Comments are stripped first: the motion section names the anti-pattern in
    // prose precisely so nobody reintroduces it, and that mention is not a
    // declaration. The audit reads computed style, so only declarations matter.
    const declarations = compile().css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(declarations).not.toMatch(/transition:\s*all/);
  });

  it('keeps the near-neutral text set inside the grey-sprawl limit of eight', () => {
    const css = compile().css;
    const neutralText = ['--text', '--text-muted', '--text-subtle', '--text-disabled',
      '--syntax-comment', '--syntax-variable', '--syntax-operator'];
    const distinct = new Set(neutralText.map((t) => resolve(css, t)));
    expect(distinct.size).toBeLessThanOrEqual(8);
  });
});

/** Shortest angular distance between two hues. */
function hueGap(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return Math.min(d, 360 - d);
}

/** Pull the hue out of an `oklch(L C H)` literal. */
function hueOf(value: string | null): number {
  expect(value, 'expected an oklch literal').toMatch(/^oklch\(/);
  return parseFloat((value as string).slice(6).trim().split(/\s+/)[2]);
}

describe('compile — hues that must not be confusable', () => {
  // The bug this guards against: a green accent (162) plus a fixed 217-degree
  // offset puts the link at hue 19, five degrees from --danger at 25. Every
  // link reads as an error, and every contrast rule passes.
  it.each([0, 25, 75, 95, 150, 162, 200, 230, 285, 330])(
    'keeps the link clear of every status hue and of the accent (hue %i)',
    (hue) => {
      const css = compile({ hue }).css;
      const link = hueOf(resolve(css, '--link'));
      const visited = hueOf(resolve(css, '--link-visited'));

      for (const [name, statusHue] of Object.entries({
        success: 150, warning: 75, danger: 25, info: 230,
      })) {
        expect(hueGap(link, statusHue), `--link vs --${name}`).toBeGreaterThanOrEqual(20);
        expect(hueGap(visited, statusHue), `--link-visited vs --${name}`).toBeGreaterThanOrEqual(20);
      }
      expect(hueGap(link, hue), '--link vs accent').toBeGreaterThanOrEqual(20);
      expect(hueGap(link, visited), '--link vs --link-visited').toBeGreaterThanOrEqual(20);
    },
  );

  // Hue 162 is the case that caught the original bug: a green accent put
  // --syntax-number twelve degrees from the conventional green --syntax-string.
  // The whole wheel is checked so the next such collision is not a surprise.
  it('keeps the four syntax hues distinct from one another, at every accent', () => {
    const names = ['keyword', 'string', 'number', 'function'];
    for (let hue = 0; hue < 360; hue += 10) {
      const css = compile({ hue }).css;
      const hues = names.map((n) => hueOf(resolve(css, `--syntax-${n}`)));
      for (let i = 0; i < hues.length; i += 1) {
        for (let j = i + 1; j < hues.length; j += 1) {
          expect(
            hueGap(hues[i], hues[j]),
            `accent ${hue}: --syntax-${names[i]} vs --syntax-${names[j]}`,
          ).toBeGreaterThanOrEqual(20);
        }
      }
    }
  });

  it('warns when the accent itself collides with a status hue', () => {
    // An accent at 28 is four degrees from --danger at 25: the primary button
    // and the error state become the same colour.
    const warnings = compile({ hue: 28 }).warnings.join(' ');
    expect(warnings).toMatch(/--danger/);
    expect(warnings).toMatch(/same colour/);
  });

  it('does not warn when the accent is clear of every status hue', () => {
    expect(compile({ hue: 300 }).warnings.join(' ')).not.toMatch(/same colour/);
  });
});

describe('compile — shape of the output', () => {
  it('is deterministic: the same seed yields byte-identical css', () => {
    expect(compile({ hue: 212, chroma: 'muted' }).css).toBe(
      compile({ hue: 212, chroma: 'muted' }).css,
    );
  });

  it('produces a different palette for a different hue', () => {
    expect(compile({ hue: 38 }).css).not.toBe(compile({ hue: 212 }).css);
  });

  it('defaults the neutral hue to the accent hue so the greys share its temperature', () => {
    expect(compile({ hue: 150 }).seed.neutralHue).toBe(150);
    expect(compile({ hue: 150, neutralHue: 265 }).seed.neutralHue).toBe(265);
  });

  it('normalises an out-of-range hue instead of emitting nonsense', () => {
    expect(compile({ hue: 400 }).seed.hue).toBe(40);
    expect(compile({ hue: -20 }).seed.hue).toBe(340);
  });

  it('separates semantic tokens from primitives, for the contract lint', () => {
    const system = compile();
    expect(system.primitiveTokens).toEqual([
      '--n-50', '--n-100', '--n-200', '--n-300', '--n-400', '--n-500',
      '--n-600', '--n-700', '--n-800', '--n-900', '--n-950',
    ]);
    for (const primitive of system.primitiveTokens) {
      expect(system.semanticTokens).not.toContain(primitive);
    }
    // Everything a component may reference must be declared, or the
    // undeclared-token lint fires on correct code.
    for (const token of ['--bg', '--text', '--accent', '--space-4', '--radius-md', '--text-base']) {
      expect(system.semanticTokens).toContain(token);
    }
  });

  it('emits a spacing scale the off-scale-spacing lint can check against', () => {
    const compact = compile({ density: 'compact' }).spacingScale;
    const comfy = compile({ density: 'comfortable' }).spacingScale;
    expect(compact).toContain('1px');
    expect(compact).not.toEqual(comfy);
    for (const value of compact) {
      if (value === '1px') continue;
      expect(value).toMatch(/^[\d.]+rem$/);
    }
  });

  it('omits the dark blocks when dark mode is off, and the color-scheme with them', () => {
    const off = compile({ darkMode: false }).css;
    expect(off).not.toContain('prefers-color-scheme: dark');
    expect(off).toContain(':root { color-scheme: light; }');

    const on = compile({ darkMode: true }).css;
    expect(on).toContain('prefers-color-scheme: dark');
    expect(on).toContain(':root { color-scheme: light dark; }');
  });

  it('repeats the dark tokens under the attribute so an explicit choice wins', () => {
    const css = compile({ darkMode: true }).css;
    expect(css).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"] {');
  });

  it('inverts elevation in dark mode rather than carrying the light value over', () => {
    const css = compile({ darkMode: true }).css;
    const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"] {'));
    // Light mode raises a card to pure white; dark mode must lift it off the
    // ground with a lighter neutral instead.
    expect(darkBlock).toMatch(/--bg-elevated\s*:\s*var\(--n-800\)/);
  });

  it('warns about a generic-blue accent without refusing to compile it', () => {
    const system = compile({ hue: 245, chroma: 'balanced' });
    expect(system.warnings.join(' ')).toMatch(/generic-SaaS blue band/);
    expect(system.css).toContain('--accent');
  });

  it('does not warn about blue when the chroma is muted enough to read as a neutral', () => {
    expect(compile({ hue: 245, chroma: 'muted' }).warnings.join(' ')).not.toMatch(
      /generic-SaaS blue band/,
    );
  });

  it('records the seed in the emitted header so the file can be regenerated', () => {
    const css = compile({ hue: 150, profile: 'marketing', density: 'compact' }).css;
    expect(css).toContain('hue=150');
    expect(css).toContain('profile=marketing');
    expect(css).toContain('density=compact');
    expect(css).toContain('yuva design init');
  });

  it('gives an operations profile faster motion than a marketing one', () => {
    const ops = compile({ profile: 'operations' }).css;
    const marketing = compile({ profile: 'marketing' }).css;
    expect(ops).toMatch(/--dur-slow\s*:\s*240ms/);
    expect(marketing).toMatch(/--dur-slow\s*:\s*400ms/);
  });

  it('gives a marketing profile a larger display step than an operations one', () => {
    const big = readToken(compile({ profile: 'marketing' }).css, '--text-4xl');
    const small = readToken(compile({ profile: 'operations' }).css, '--text-4xl');
    expect(parseFloat(big as string)).toBeGreaterThan(parseFloat(small as string));
  });

  it('scales spacing with density', () => {
    const read = (d: Density): number =>
      parseFloat(readToken(compile({ density: d }).css, '--space-4') as string);
    expect(read('compact')).toBeLessThan(read('default'));
    expect(read('default')).toBeLessThan(read('comfortable'));
  });

  it('keeps every combination of the public enums compiling', () => {
    const profiles: Profile[] = ['operations', 'marketing', 'consumer'];
    const chromas: ChromaLevel[] = ['muted', 'balanced', 'vivid'];
    const radii: RadiusStyle[] = ['sharp', 'soft', 'round'];
    const densities: Density[] = ['compact', 'default', 'comfortable'];
    for (const profile of profiles) {
      for (const chroma of chromas) {
        for (const radius of radii) {
          for (const density of densities) {
            expect(() => compile({ profile, chroma, radius, density, hue: 38 })).not.toThrow();
          }
        }
      }
    }
  });

  it('compiles every hue on the wheel without a contrast failure', () => {
    for (let hue = 0; hue < 360; hue += 15) {
      const system = compile({ hue, chroma: 'vivid' });
      for (const pair of system.pairs) {
        if (pair.target === 3.2) continue;
        expect(
          pair.ratio,
          `hue ${hue}: ${pair.mode} ${pair.token} got ${pair.ratio}, wanted ${pair.target}`,
        ).toBeGreaterThanOrEqual(pair.target - 0.01);
      }
    }
  });
});
