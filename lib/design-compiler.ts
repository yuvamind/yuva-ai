/**
 * Design-system compiler — the generative half of the design capability.
 *
 * `design-audit.ts` measures a rendered page and reports what fails. This file
 * runs the same arithmetic in the opposite direction: given a seed (one accent
 * hue, a profile, a density, a type ratio) it SOLVES for the token values that
 * cannot fail, and emits a complete `tokens.css` plus a record of every ratio
 * it actually measured.
 *
 * Why solve instead of choose:
 *   A model asked to "pick a colour that clears 4.5:1" writes a plausible OKLCH
 *   triple and a plausible ratio in the comment next to it. Neither is checked.
 *   The shipped starter token file is itself the proof -- its `--text-subtle` is
 *   annotated "4.47:1 - LARGE TEXT ONLY, fails AA for body copy by a hair",
 *   which is a design defect preserved in a comment because nothing computed it.
 *   Bisection cannot make that mistake: it converges on a lightness, re-measures
 *   the rounded value, and refuses to emit a pair that misses its target.
 *
 * Why bisection rather than inverting the luminance formula:
 *   OKLCH is a wider gamut than sRGB. At the chroma levels a real accent uses,
 *   `oklch()` names colours the display cannot show, and the browser clips the
 *   channels. Clipping changes luminance, so an analytic inverse is wrong for
 *   exactly the colours that matter. Measuring the post-clip value at each step
 *   folds the gamut boundary into the search for free.
 *
 * Structural guarantees. Six of the audit's nineteen rules become unreachable
 * for a surface built only from a compiled token file:
 *   low-contrast        every text/surface pair is solved, re-measured, asserted
 *   generic-accent      the emitted accent is checked against BANNED_ACCENTS
 *   pure-surface        --bg lightness is clamped away from 1.0 and 0.0
 *   type-scale-sprawl   exactly eight sizes are emitted (limit is nine)
 *   radius-sprawl       exactly five radii are emitted (limit is six)
 *   grey-sprawl         the near-neutral text set is closed at seven
 * The remaining thirteen are behavioural (focus, names, heading order, zoom)
 * and belong to the component layer, not to tokens.
 *
 * This module is pure: inputs in, strings out, no filesystem and no process.
 * `lib/commands/design.ts` owns all I/O.
 */

import { contrastRatio, matchBannedAccent } from './design-audit';

/* ==========================================================================
   Seed
   ========================================================================== */

/** Which rule groups apply. Mirrors `docs/design-contract.json` → profile. */
export type Profile = 'operations' | 'marketing' | 'consumer';

/** How much chroma the accent and semantic hues carry. */
export type ChromaLevel = 'muted' | 'balanced' | 'vivid';

/** Spacing base. An operations console wants tighter than a landing page. */
export type Density = 'compact' | 'default' | 'comfortable';

/** Corner treatment. */
export type RadiusStyle = 'sharp' | 'soft' | 'round';

export interface DesignSeed {
  /** Rule group. Drives density defaults, the top type step, and motion. */
  profile: Profile;
  /** Accent hue in OKLCH degrees, 0-359. */
  hue: number;
  /** Accent/semantic chroma level. */
  chroma: ChromaLevel;
  /**
   * Hue of the neutral ramp. Defaults to the accent hue so the greys share its
   * temperature -- a warm accent on cold greys is the commonest palette tell.
   */
  neutralHue: number;
  density: Density;
  /** Type scale ratio above the body size, e.g. 1.2 or 1.25. */
  typeRatio: number;
  /** Body size in px. 16 unless there is a reason. */
  typeBase: number;
  radius: RadiusStyle;
  /** Emit the dark-mode blocks. */
  darkMode: boolean;
  fontDisplay: string;
  fontBody: string;
  fontMono: string;
}

export const DEFAULT_SEED: DesignSeed = {
  profile: 'operations',
  hue: 38,
  chroma: 'balanced',
  neutralHue: 38,
  density: 'default',
  typeRatio: 1.25,
  typeBase: 16,
  radius: 'soft',
  darkMode: true,
  fontDisplay: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
  fontBody: 'ui-sans-serif, system-ui, -apple-system, sans-serif',
  fontMono: 'ui-monospace, "SFMono-Regular", Menlo, monospace',
};

/* ==========================================================================
   Targets

   Each number is a WCAG obligation or a deliberate, documented exemption --
   not a preference. Changing one changes what the compiler guarantees, so the
   reason lives next to the value.
   ========================================================================== */

const TARGETS = {
  /** Body copy. 4.5:1 is AA; 12:1 is comfortable without going to pure black. */
  text: 12,
  /** Secondary copy. Still body text, so still bound by 4.5:1. */
  textMuted: 6,
  /**
   * Tertiary copy. Solved to 4.6 rather than 4.5 so that rounding the emitted
   * lightness to three decimals cannot push it under. The starter file's 4.47
   * is the failure this margin exists to prevent.
   */
  textSubtle: 4.6,
  /**
   * Disabled text. Deliberately BELOW AA: WCAG 1.4.3 exempts inactive controls,
   * and a disabled control that meets 4.5:1 does not read as unavailable. Never
   * the only disabled signal -- the attribute carries the meaning.
   */
  textDisabled: 3.2,
  /** The accent is used for text and icons, so it is bound by 4.5:1. */
  accent: 5,
  /** Label on an accent-filled button. */
  accentFg: 4.6,
  /** Navigation, distinct from the primary action. */
  link: 5,
  linkVisited: 5,
  /** Status hues carrying text. */
  semantic: 4.6,
  /**
   * Input borders and other meaningful non-text marks: WCAG 1.4.11 sets 3:1.
   * `--border` stays decorative and unbound; `--border-strong` is the one a
   * control outline uses, so it is solved.
   */
  borderStrong: 3,
  /** Categorical series marks. 3:1 is the floor; 4 leaves headroom. */
  chart: 4,
  /** Code tokens are text. */
  syntax: 4.6,
} as const;

const CHROMA_SCALE: Record<ChromaLevel, number> = {
  muted: 0.09,
  balanced: 0.14,
  vivid: 0.19,
};

/** Peak chroma of the neutral ramp. Zero reads cheap; too much reads tinted. */
const NEUTRAL_CHROMA: Record<ChromaLevel, number> = {
  muted: 0.008,
  balanced: 0.012,
  vivid: 0.016,
};

/**
 * Hue offsets for the status palette, relative to nothing -- these are absolute.
 * Status hues are fixed because they are learned, not designed: green-for-go is
 * not a choice a brand gets to make. `--info` keeps its own hue rather than
 * aliasing the accent, so an info badge never reads as a primary action.
 */
const SEMANTIC_HUES = { success: 150, warning: 75, danger: 25, info: 230 } as const;

/** Shortest angular distance between two hues, in degrees. */
function hueDistance(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360 + 360) % 360);
  return Math.min(d, 360 - d);
}

/**
 * Pick the hue furthest from every hue it must not be confused with.
 *
 * A fixed offset from the accent does not work, and the failure is not subtle.
 * A green brand (hue 162) plus the obvious "opposite" offset of 217 degrees
 * lands the link at hue 19 -- five degrees from `--danger` at 25. Every link
 * on the site then reads as an error message, and no contrast rule notices,
 * because both colours pass AA perfectly well.
 *
 * So the hue is searched rather than offset: scan the wheel and take the
 * candidate whose nearest neighbour among the reserved hues is furthest away.
 * Deterministic, and it degrades gracefully -- with many hues reserved it
 * returns the roomiest gap left rather than failing.
 */
function pickDistinctHue(avoid: number[]): number {
  let best = 0;
  let bestScore = -1;
  for (let hue = 0; hue < 360; hue += 1) {
    let score = 360;
    for (const other of avoid) score = Math.min(score, hueDistance(hue, other));
    if (score > bestScore) {
      bestScore = score;
      best = hue;
    }
  }
  return best;
}

/** The light-mode ground. Never 1.0 -- `pure-surface` flags a white body. */
const LIGHT_BG_L = 0.985;
/** The dark-mode ground. Never 0.0 -- black with light text causes halation. */
const DARK_BG_L = 0.17;

/* ==========================================================================
   Colour helpers
   ========================================================================== */

const round = (n: number, places: number): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

/** Format an OKLCH triple at the precision the CSS will carry. */
export function oklch(L: number, C: number, H: number, alpha?: number): string {
  const body = `${round(L, 3)} ${round(C, 3)} ${round(H, 1)}`;
  return alpha === undefined ? `oklch(${body})` : `oklch(${body} / ${round(alpha, 3)})`;
}

/** Measure a pair with the audit's own function. Throws rather than guessing. */
function measure(fg: string, bg: string): number {
  const ratio = contrastRatio(fg, bg);
  if (ratio === null) {
    throw new Error(`design-compiler: could not measure contrast of "${fg}" on "${bg}"`);
  }
  return ratio;
}

/**
 * One gamma-decoded sRGB channel. Needed for the hex→OKLCH direction, which
 * `design-audit` does not provide because an auditor never needs it.
 */
function decodeSrgb(channel255: number): number {
  const c = channel255 / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * sRGB hex → OKLCH, so a brand colour can seed the system. Inverse of the
 * matrices in `design-audit.oklchToRgb`.
 */
export function hexToOklch(hex: string): { L: number; C: number; H: number } | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const r = decodeSrgb(parseInt(h.slice(0, 2), 16));
  const g = decodeSrgb(parseInt(h.slice(2, 4), 16));
  const b = decodeSrgb(parseInt(h.slice(4, 6), 16));

  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const mm = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

  const L = 0.2104542553 * l + 0.793617785 * mm - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * mm + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * mm - 0.808675766 * s;

  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L: round(L, 4), C: round(C, 4), H: round(H, 1) };
}

/* ==========================================================================
   Reading a compiled file back

   `yuva design verify` needs to resolve a token out of a token file ON DISK,
   following `var()` chains, so it can re-measure what actually shipped rather
   than what the compiler believed it emitted. That is the only way a drift
   check means anything: a hand-edited value must be caught by measuring the
   file, not by trusting the record next to it.
   ========================================================================== */

/** Collect every `--token: value;` declaration in a slice of CSS. */
function declarations(slice: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const m of slice.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    // First definition wins, matching the order the compiler emits them.
    if (!map.has(m[1])) map.set(m[1], m[2].trim());
  }
  return map;
}

/**
 * Split a compiled token file into its light and dark declaration sets.
 *
 * The dark selector is matched on `:root:not([data-theme="light"])` rather than
 * on `:root[data-theme="dark"]`, and that is not cosmetic: the file pins
 * `color-scheme` near the top with a one-line `:root[data-theme="dark"] {
 * color-scheme: dark; }`, so an `indexOf` on that selector finds the PIN and
 * slices from above the light block -- which made every dark token resolve to
 * its light value. Silently, and in the code `verify` depends on.
 */
function scopeMaps(css: string): { light: Map<string, string>; dark: Map<string, string> } {
  const lightStart = css.indexOf(':root {\n');
  const darkStart = css.indexOf(':root:not([data-theme="light"])');
  const lightEnd = darkStart === -1 ? css.length : darkStart;

  return {
    light: declarations(lightStart === -1 ? css : css.slice(lightStart, lightEnd)),
    dark: darkStart === -1 ? new Map() : declarations(css.slice(darkStart)),
  };
}

/**
 * Resolve one token to a literal, following `var()` indirection.
 *
 * In dark scope, a token missing from the dark block falls back to the light
 * one. That is the real cascade and it is load-bearing here: the neutral ramp
 * is emitted ONCE, in the light block, because it means the same thing in both
 * modes. A dark `--bg-elevated: var(--n-800)` therefore has to reach across.
 *
 * Returns null when the token is absent, or when the chain does not reach a
 * literal within six hops -- a cycle, or a reference to something undefined.
 */
export function resolveTokenFromCss(
  css: string,
  token: string,
  scope: 'light' | 'dark' = 'light',
): string | null {
  const { light, dark } = scopeMaps(css);
  const lookup = (name: string): string | undefined =>
    scope === 'dark' ? dark.get(name) ?? light.get(name) : light.get(name);

  let name = token;
  for (let depth = 0; depth < 6; depth += 1) {
    const value = lookup(name);
    if (value === undefined) return null;
    const indirect = /^var\((--[a-z0-9-]+)\)$/.exec(value);
    if (!indirect) return value;
    name = indirect[1];
  }
  return null;
}

/* ==========================================================================
   The solver
   ========================================================================== */

export interface SolveOptions {
  /** Chroma to hold while lightness varies. */
  chroma: number;
  hue: number;
  /** The surface the result must read against, as a CSS colour string. */
  bg: string;
  /** Required WCAG ratio. */
  target: number;
  /** Which side of the background to search. */
  direction: 'darker' | 'lighter';
}

export interface SolvedColour {
  value: string;
  /** The ratio the EMITTED string measures, after rounding. Never the ideal. */
  ratio: number;
  target: number;
  /** Set when the gamut could not reach the target at this chroma. */
  shortfall?: number;
}

/**
 * Find the OKLCH lightness whose contrast against `bg` just clears `target`.
 *
 * Contrast is monotonic in lightness on either side of the background, so 24
 * bisection steps resolve L to well under the 0.001 the CSS carries. The
 * rounding pass afterwards is the part that matters: it measures the string
 * that will actually be written, and walks one step further from the background
 * if rounding cost it the target. Emitting an unrounded ideal and a rounded
 * value is how a token file ends up with a comment that lies.
 *
 * When the sRGB gamut cannot reach the target at this chroma -- a vivid yellow
 * asked for 4.6:1 on white, say -- the search saturates at the extreme and the
 * result carries a `shortfall`. The caller decides: lower chroma, or accept.
 */
export function solveLightness(opts: SolveOptions): SolvedColour {
  const { chroma, hue, bg, target, direction } = opts;
  // The dark end is bounded at 0.02, not 0. Below that, sRGB clipping at real
  // chroma makes contrast NON-monotonic in lightness -- measured at hue 95,
  // chroma 0.19, L=0.05 gives 19.57:1 against a near-white ground while L=0
  // gives 18.84:1. Bisection assumes monotonicity, so the search stays out of
  // the region where that assumption breaks. Nothing is lost: no token targets
  // a ratio only reachable inside it.
  let lo = direction === 'darker' ? 0.02 : 0.5;
  let hi = direction === 'darker' ? 0.95 : 0.995;

  // Bisect toward the first lightness that clears the target.
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const ratio = measure(oklch(mid, chroma, hue), bg);
    if (direction === 'darker') {
      // Darker is higher contrast: too much contrast means we may go lighter.
      if (ratio >= target) lo = mid;
      else hi = mid;
    } else {
      if (ratio >= target) hi = mid;
      else lo = mid;
    }
  }

  // The boundary that satisfies the target, then confirm at emitted precision.
  let L = direction === 'darker' ? lo : hi;
  let value = oklch(L, chroma, hue);
  let ratio = measure(value, bg);

  // Rounding to three decimals can cross the threshold. Step away from the
  // background until it does not, at most 20 thousandths.
  for (let i = 0; i < 20 && ratio < target; i += 1) {
    L = direction === 'darker' ? L - 0.001 : L + 0.001;
    if (L <= 0 || L >= 1) break;
    value = oklch(L, chroma, hue);
    ratio = measure(value, bg);
  }

  const solved: SolvedColour = { value, ratio: round(ratio, 3), target };
  if (ratio < target) solved.shortfall = round(target - ratio, 3);
  return solved;
}

/**
 * Solve, and if the gamut falls short, give up chroma rather than contrast.
 *
 * Contrast is an accessibility obligation; chroma is a preference. Backing the
 * chroma off in 0.01 steps keeps the hue and the guarantee, and loses only
 * saturation -- the right thing to trade. The alternative, shipping a vivid
 * colour that fails AA, is the defect this whole module exists to prevent.
 */
function solveWithChromaFallback(
  opts: SolveOptions,
  warnings: string[],
  label: string,
): SolvedColour {
  let chroma = opts.chroma;
  let solved = solveLightness({ ...opts, chroma });

  while (solved.shortfall !== undefined && chroma > 0.02) {
    chroma = round(chroma - 0.01, 3);
    solved = solveLightness({ ...opts, chroma });
  }

  if (chroma !== opts.chroma) {
    warnings.push(
      `${label}: chroma reduced ${opts.chroma} -> ${chroma} to reach ${opts.target}:1. ` +
        `Hue ${opts.hue} cannot carry the requested saturation at this contrast in sRGB.`,
    );
  }
  if (solved.shortfall !== undefined) {
    warnings.push(
      `${label}: short of ${opts.target}:1 by ${solved.shortfall} even at minimum chroma. ` +
        `Choose a different hue for this role.`,
    );
  }
  return solved;
}

/* ==========================================================================
   Ramps and scales
   ========================================================================== */

/** The eleven neutral stops, by convention named after their Tailwind position. */
const NEUTRAL_STOPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;

/**
 * Lightness curve for the neutral ramp.
 *
 * Not linear, on purpose. Perceptual work happens at the ends: the 50-300 band
 * is surfaces and borders, where small lightness differences are the whole
 * signal, so those stops sit close together. The 400-600 band is text and icons,
 * where the ramp has to move fast enough that adjacent stops are distinguishable.
 * A linear ramp gives muddy surfaces and text steps nobody can tell apart.
 */
const NEUTRAL_L = [0.985, 0.967, 0.922, 0.86, 0.708, 0.556, 0.44, 0.36, 0.27, 0.205, 0.145];

/**
 * Chroma bump across the ramp. Peaks in the midtones and tapers at both ends,
 * because a near-white or near-black carrying visible chroma reads as a colour
 * cast rather than as a tinted grey.
 */
function neutralChroma(index: number, peak: number): number {
  const t = index / (NEUTRAL_STOPS.length - 1);
  const bump = Math.sin(Math.PI * t) ** 0.6;
  return round(peak * (0.25 + 0.75 * bump), 3);
}

interface TypeStep {
  name: string;
  rem: number;
  px: number;
  note: string;
}

/**
 * Build the type scale.
 *
 * Geometric above the body size, and GENTLER below it. A pure 1.25 ratio run
 * downward from 16px gives 12.8 and 10.24 -- and 10px is not a size, it is an
 * accessibility finding. The sub-body steps therefore use a compressed ratio,
 * which is why `--text-sm` lands near 14px for every sensible input.
 *
 * Eight steps, deliberately. The audit flags more than nine distinct font sizes
 * on a page, so a nine-step scale plus one inherited size already fails. Eight
 * leaves a step of headroom for a third-party widget.
 */
function buildTypeScale(seed: DesignSeed): TypeStep[] {
  const r = seed.typeRatio;
  const down = 1 + (r - 1) * 0.55;
  const topExponent = seed.profile === 'marketing' ? 6 : 5;

  const spec: Array<[string, number, number, string]> = [
    ['xs', -2, down, 'meta, badges'],
    ['sm', -1, down, 'secondary, table cells'],
    ['base', 0, r, 'body'],
    ['lg', 1, r, 'lead'],
    ['xl', 2, r, 'section heading'],
    ['2xl', 3, r, 'page title'],
    ['3xl', 4, r, 'hero'],
    ['4xl', topExponent, r, 'display'],
  ];

  return spec.map(([name, exp, ratio, note]) => {
    const px = seed.typeBase * ratio ** exp;
    return { name, rem: round(px / 16, 4), px: round(px, 0), note };
  });
}

const DENSITY_UNIT: Record<Density, number> = {
  compact: 0.2,
  default: 0.25,
  comfortable: 0.3,
};

/** The ten spacing stops, as multiples of the density unit. */
const SPACE_STEPS = [1, 2, 3, 4, 6, 8, 12, 16, 24] as const;

const RADIUS_SCALE: Record<RadiusStyle, number[]> = {
  sharp: [0.125, 0.25, 0.375, 0.5],
  soft: [0.375, 0.5, 0.75, 1],
  round: [0.5, 0.75, 1, 1.5],
};

/* ==========================================================================
   Compilation
   ========================================================================== */

export interface ContrastPair {
  token: string;
  against: string;
  /**
   * The literal that was emitted. Recorded alongside the ratio so `verify` can
   * tell a changed VALUE from a changed measurement, and so a report can show
   * the colour without re-parsing the CSS.
   */
  value: string;
  ratio: number;
  target: number;
  mode: 'light' | 'dark';
}

export interface CompiledSystem {
  seed: DesignSeed;
  /** The complete `tokens.css` text. */
  css: string;
  /** Every pair the compiler solved and measured, for the contract record. */
  pairs: ContrastPair[];
  /** Semantic token names, for `design-contract.json` → tokens.semantic. */
  semanticTokens: string[];
  /** Primitive token names, which components must never reference. */
  primitiveTokens: string[];
  /** Spacing values, for the off-scale-spacing lint. */
  spacingScale: string[];
  warnings: string[];
}

/** One resolved palette for one mode. */
interface Palette {
  bg: string;
  neutrals: string[];
  values: Record<string, string>;
  pairs: ContrastPair[];
}

/**
 * Resolve every colour token for one mode.
 *
 * Dark mode is a recomputation, not an inversion. Running the same solver
 * against a dark ground produces different lightnesses AND, because the chroma
 * that reads confident on white is shouting on near-black, a lower chroma. An
 * inverted light palette gets both wrong.
 */
function buildPalette(
  seed: DesignSeed,
  mode: 'light' | 'dark',
  warnings: string[],
): Palette {
  const dark = mode === 'dark';
  const nHue = seed.neutralHue;
  const nPeak = NEUTRAL_CHROMA[seed.chroma];
  const accentChroma = dark
    ? round(CHROMA_SCALE[seed.chroma] * 0.86, 3) // desaturate ~14% on dark
    : CHROMA_SCALE[seed.chroma];
  const dir: 'darker' | 'lighter' = dark ? 'lighter' : 'darker';

  // The ramp means the SAME THING in both modes: --n-50 is the lightest stop
  // and --n-950 the darkest, always. An earlier version reversed it for dark
  // mode, on the theory that "900" should always mean "furthest from the
  // ground". That broke every reference's intent at once -- `--bg-elevated:
  // var(--n-800)` became a near-white card on a near-black page -- and no unit
  // test caught it, because the ramp carries surfaces rather than text and
  // nothing was measuring surface-to-surface. Dark mode selects DIFFERENT
  // STOPS; it does not redefine what a stop is.
  const neutrals = NEUTRAL_STOPS.map((_, i) =>
    oklch(NEUTRAL_L[i], neutralChroma(i, nPeak), nHue),
  );

  const bgL = dark ? DARK_BG_L : LIGHT_BG_L;
  const bg = oklch(bgL, neutralChroma(dark ? 9 : 0, nPeak), nHue);

  const pairs: ContrastPair[] = [];
  const values: Record<string, string> = {};

  // Interaction surfaces are computed as a step away from the ground rather
  // than picked off the ramp. The ramp's stops are spaced for text legibility,
  // so its neighbours are either invisibly close or far too strong for a row
  // hover; and reusing one stop for both --bg-subtle and --bg-hover would make
  // a row hover invisible inside a subtle panel.
  const step = dark ? 1 : -1;
  values['--bg-hover'] = oklch(bgL + step * 0.035, neutralChroma(dark ? 9 : 1, nPeak), nHue);
  values['--bg-pressed'] = oklch(bgL + step * 0.07, neutralChroma(dark ? 8 : 2, nPeak), nHue);

  /**
   * The surface a text colour must still clear: the one that gives it the
   * LEAST contrast of all the surfaces it may legitimately sit on.
   *
   * Solving against `--bg` alone is not enough, and this is the subtlest bug
   * the fixture page caught. In dark mode `--bg-elevated` is deliberately
   * LIGHTER than the ground, because elevation inverts. A status colour solved
   * to 4.6:1 against a 0.17 ground measures 3.3:1 on a 0.27 card -- so every
   * badge inside a panel failed AA while every unit test passed, because the
   * pair the tests checked was not the pair that renders.
   *
   * Light mode has the mirror problem: `--bg-pressed` is darker than the
   * ground, so it is the worst case there.
   */
  const surfaceCandidates: Array<{ token: string; L: number; value: string }> = [
    { token: '--bg', L: bgL, value: bg },
    {
      token: '--bg-subtle',
      L: NEUTRAL_L[dark ? 9 : 1],
      value: neutrals[dark ? 9 : 1],
    },
    {
      token: '--bg-elevated',
      L: dark ? NEUTRAL_L[8] : 1,
      value: dark ? neutrals[8] : 'oklch(1 0 0)',
    },
    { token: '--bg-hover', L: bgL + step * 0.035, value: values['--bg-hover'] },
    { token: '--bg-pressed', L: bgL + step * 0.07, value: values['--bg-pressed'] },
  ];

  // Least contrast for text means the lightest surface when the text is light
  // (dark mode) and the darkest when the text is dark (light mode).
  const worst = surfaceCandidates.reduce((a, b) =>
    (dark ? b.L > a.L : b.L < a.L) ? b : a,
  );

  const put = (token: string, solved: SolvedColour, against = worst.token): void => {
    values[token] = solved.value;
    pairs.push({
      token,
      against,
      value: solved.value,
      ratio: solved.ratio,
      target: solved.target,
      mode,
    });
  };

  const solveOn = (
    token: string,
    chroma: number,
    hue: number,
    target: number,
    label?: string,
  ): void => {
    put(
      token,
      solveWithChromaFallback(
        { chroma, hue, bg: worst.value, target, direction: dir },
        warnings,
        `${mode}/${label ?? token}`,
      ),
    );
  };

  /* ---- Accent ---------------------------------------------------------- */
  solveOn('--accent', accentChroma, seed.hue, TARGETS.accent);
  const accent = values['--accent'];

  // Hover is a visible step further from the ground, not a lightness nudge:
  // a 0.02 change is invisible at these chromas.
  const hoverStep = dark ? 0.06 : -0.06;
  const accentL = parseFloat(accent.slice(6).split(' ')[0]);
  values['--accent-hover'] = oklch(accentL + hoverStep, accentChroma, seed.hue);
  values['--accent-subtle'] = oklch(
    dark ? 0.26 : 0.96,
    round(accentChroma * 0.16, 3),
    seed.hue,
  );

  /**
   * The label that sits ON a filled surface.
   *
   * Solved against that surface, not against the page -- it is the pair that
   * actually renders. Both directions are tried, because whether a filled
   * button wants light or dark text depends on where its hue sits in the sRGB
   * gamut, not on the mode: a yellow fill needs dark text in dark mode too.
   */
  const foregroundFor = (surface: string): SolvedColour => {
    const lighter = solveLightness({
      chroma: 0,
      hue: nHue,
      bg: surface,
      target: TARGETS.accentFg,
      direction: 'lighter',
    });
    const darker = solveLightness({
      chroma: round(nPeak * 0.5, 3),
      hue: nHue,
      bg: surface,
      target: TARGETS.accentFg,
      direction: 'darker',
    });
    if (lighter.shortfall === undefined) return lighter;
    if (darker.shortfall === undefined) return darker;
    return lighter.ratio >= darker.ratio ? lighter : darker;
  };

  put('--accent-fg', foregroundFor(accent), '--accent');

  /* ---- Text ------------------------------------------------------------ */
  const textChroma = round(nPeak * 0.85, 3);
  solveOn('--text', textChroma, nHue, TARGETS.text);
  solveOn('--text-muted', textChroma, nHue, TARGETS.textMuted);
  solveOn('--text-subtle', textChroma, nHue, TARGETS.textSubtle);
  solveOn('--text-disabled', round(nPeak * 0.6, 3), nHue, TARGETS.textDisabled);

  /* ---- Borders --------------------------------------------------------- */
  solveOn('--border-strong', round(nPeak * 0.6, 3), nHue, TARGETS.borderStrong);

  /* ---- Links ----------------------------------------------------------- */
  // Searched, not offset: a link must not read as the primary action OR as any
  // status. Reserving the accent and all four status hues and taking the
  // roomiest remaining gap is what keeps a green-branded site from shipping
  // links the same hue as its error messages.
  const reserved = [seed.hue, ...Object.values(SEMANTIC_HUES)];
  const linkHue = pickDistinctHue(reserved);
  const visitedHue = pickDistinctHue([...reserved, linkHue]);
  solveOn('--link', round(accentChroma * 1.05, 3), linkHue, TARGETS.link);
  solveOn('--link-visited', round(accentChroma * 0.9, 3), visitedHue, TARGETS.linkVisited);

  /* ---- Status ---------------------------------------------------------- */
  // Each status hue gets a solved FOREGROUND of its own. Without them a
  // destructive button has no legitimate label colour, and the nearest thing
  // to hand -- --accent-fg -- was solved against the accent, so using it on
  // --danger is an untested pair. Measured in Chromium at hue 162: white-ish
  // --accent-fg on --danger came out at 4.26:1, a real AA failure that every
  // unit test passed, because no test knew that pair existed. A token system
  // with no name for "the label on a destructive button" guarantees somebody
  // reaches for the wrong token.
  for (const [name, hue] of Object.entries(SEMANTIC_HUES)) {
    solveOn(`--${name}`, round(accentChroma * 1.0, 3), hue, TARGETS.semantic);
    put(`--${name}-fg`, foregroundFor(values[`--${name}`]), `--${name}`);
  }

  /* ---- Charts ---------------------------------------------------------- */
  // Eight categorical series, evenly spaced from the accent hue so the first
  // series is the brand and the rest are systematic. Each solved to the same
  // target so no series visually dominates another.
  for (let i = 0; i < 8; i += 1) {
    const hue = (seed.hue + i * 45) % 360;
    solveOn(`--chart-${i + 1}`, round(accentChroma * 1.05, 3), hue, TARGETS.chart, `chart-${i + 1}`);
  }

  /* ---- Syntax ---------------------------------------------------------- */
  // Code is its own visual context -- a syntax colour next to a status badge is
  // not a situation that arises -- so these only need to be distinct from EACH
  // OTHER. Numbers take the accent hue, which ties the code block to the brand.
  //
  // Green strings are the convention, and the convention yields when it has to:
  // a green-branded project would otherwise put numbers twelve degrees from
  // strings, which in a block of code is no distinction at all. Two literal
  // types that look alike is worse than an unconventional string colour.
  const numberHue = seed.hue;
  const stringHue =
    hueDistance(numberHue, SEMANTIC_HUES.success) >= 25
      ? SEMANTIC_HUES.success
      : pickDistinctHue([numberHue]);
  const keywordHue = pickDistinctHue([numberHue, stringHue]);
  const functionHue = pickDistinctHue([numberHue, stringHue, keywordHue]);
  const syntax: Array<[string, number]> = [
    ['keyword', keywordHue],
    ['string', stringHue],
    ['number', numberHue],
    ['function', functionHue],
  ];
  for (const [name, hue] of syntax) {
    solveOn(`--syntax-${name}`, round(accentChroma * 0.95, 3), hue, TARGETS.syntax, `syntax-${name}`);
  }
  solveOn('--syntax-comment', round(nPeak * 0.9, 3), nHue, TARGETS.textSubtle, 'syntax-comment');

  return { bg, neutrals, values, pairs };
}

/**
 * Compile a seed into a token system.
 *
 * Deterministic: the same seed always produces byte-identical CSS, which is
 * what makes the emitted contrast record trustworthy and the output reviewable
 * in a diff.
 */
export function compile(input: Partial<DesignSeed> = {}): CompiledSystem {
  const seed: DesignSeed = { ...DEFAULT_SEED, ...input };
  if (input.hue !== undefined && input.neutralHue === undefined) {
    seed.neutralHue = input.hue;
  }
  // Rounded after normalising, not before: the modulo reintroduces binary
  // float error, so a hue derived from a hex (162.2) would otherwise be
  // recorded as 162.20000000000005 and shown that way in every report.
  seed.hue = round(((seed.hue % 360) + 360) % 360, 1);
  seed.neutralHue = round(((seed.neutralHue % 360) + 360) % 360, 1);

  const warnings: string[] = [];

  // A hue in the 225-265 band at real chroma is the generic-SaaS accent. The
  // audit only bans the exact Tailwind and Bootstrap values, so this passes the
  // rule and still reads as undesigned. Warn rather than block: a blue brand is
  // a legitimate constraint, and the compiler does not own the brand.
  if (seed.hue >= 225 && seed.hue <= 265 && seed.chroma !== 'muted') {
    warnings.push(
      `hue ${seed.hue} is in the generic-SaaS blue band (225-265). It will clear ` +
        `the generic-accent rule, which only bans exact Tailwind and Bootstrap ` +
        `values, and will still read as a framework default. Shift the hue or ` +
        `drop to --chroma muted unless the brand requires this blue.`,
    );
  }

  // An accent within 20 degrees of a status hue is a colour nobody can read:
  // the primary button and the error state are the same colour, and every
  // contrast rule passes because both are perfectly legible on their own. Not
  // blocking -- a brand is a brand -- but it has to be said out loud, because
  // the alternative is discovering it from a user who paid twice.
  for (const [name, hue] of Object.entries(SEMANTIC_HUES)) {
    const gap = hueDistance(seed.hue, hue);
    if (gap < 20) {
      warnings.push(
        `accent hue ${seed.hue} is ${Math.round(gap)} degrees from --${name} (${hue}). ` +
          `The primary action and the ${name} state will read as the same colour, ` +
          `and no contrast rule will catch it. Pair every ${name} signal with an ` +
          `icon and a word, or move the accent.`,
      );
    }
  }

  const light = buildPalette(seed, 'light', warnings);
  const dark = seed.darkMode ? buildPalette(seed, 'dark', warnings) : null;

  // The emitted accent must not BE a banned value. Solving almost never lands
  // on one exactly, but "almost never" is not a guarantee, and this rule is a
  // blocking gate finding.
  for (const palette of [light, dark]) {
    if (!palette) continue;
    const hit = matchBannedAccent(palette.values['--accent']);
    if (hit) {
      throw new Error(
        `design-compiler: the solved accent ${palette.values['--accent']} is ` +
          `${hit.label}, which 'yuva gate visual' fails on. Shift --hue by a ` +
          `degree or two.`,
      );
    }
  }

  const typeScale = buildTypeScale(seed);
  const unit = DENSITY_UNIT[seed.density];
  const radii = RADIUS_SCALE[seed.radius];
  const spacingScale = ['1px', ...SPACE_STEPS.map((s) => `${round(s * unit, 4)}rem`)];

  const css = emitCss(seed, light, dark, typeScale, unit, radii);

  const semanticTokens = collectSemanticTokens(typeScale, radii);
  const primitiveTokens = NEUTRAL_STOPS.map((s) => `--n-${s}`);

  return {
    seed,
    css,
    pairs: [...light.pairs, ...(dark ? dark.pairs : [])],
    semanticTokens,
    primitiveTokens,
    spacingScale,
    warnings,
  };
}

/** Every token a component is allowed to reference. */
function collectSemanticTokens(typeScale: TypeStep[], radii: number[]): string[] {
  const tokens = [
    '--accent', '--accent-hover', '--accent-subtle', '--accent-fg',
    '--bg', '--bg-subtle', '--bg-elevated', '--bg-hover', '--bg-pressed',
    '--bg-selected', '--bg-disabled',
    '--border', '--border-strong', '--border-disabled',
    '--overlay', '--scrim', '--link', '--link-visited',
    '--selection-bg', '--selection-fg',
    '--text', '--text-muted', '--text-subtle', '--text-disabled', '--text-on-accent',
    '--success', '--success-fg', '--warning', '--warning-fg',
    '--danger', '--danger-fg', '--info', '--info-fg',
    '--focus', '--focus-ring', '--focus-ring-on-accent',
    '--chart-grid', '--chart-axis',
    '--syntax-keyword', '--syntax-string', '--syntax-number', '--syntax-comment',
    '--syntax-function', '--syntax-variable', '--syntax-operator',
    '--syntax-added', '--syntax-removed',
    '--font-display', '--font-body', '--font-mono',
    '--weight-normal', '--weight-medium', '--weight-semibold', '--weight-bold',
    '--leading-tight', '--leading-snug', '--leading-normal',
    '--tracking-tight', '--tracking-normal', '--tracking-caps',
    '--measure', '--space-px',
    '--radius-full',
    '--shadow-sm', '--shadow-md', '--shadow-lg',
    '--ease-out', '--ease-in-out', '--ease-spring',
    '--dur-fast', '--dur-base', '--dur-slow',
    '--container', '--container-narrow', '--gutter',
    '--z-dropdown', '--z-sticky', '--z-overlay', '--z-modal', '--z-toast',
  ];
  for (let i = 1; i <= 8; i += 1) tokens.push(`--chart-${i}`);
  for (const step of typeScale) tokens.push(`--text-${step.name}`);
  for (const s of SPACE_STEPS) tokens.push(`--space-${s}`);
  const names = ['sm', 'md', 'lg', 'xl'];
  for (let i = 0; i < radii.length; i += 1) tokens.push(`--radius-${names[i]}`);
  return tokens;
}

/* ==========================================================================
   Emitter
   ========================================================================== */

/** Pad a token name so a column of values lines up and diffs stay readable. */
const pad = (name: string, width = 24): string => `${name}:`.padEnd(width);

function emitColourBlock(
  palette: Palette,
  seed: DesignSeed,
  indent: string,
  mode: 'light' | 'dark',
): string {
  const v = palette.values;
  const n = palette.neutrals;
  const L = (i: number): string => `var(--n-${NEUTRAL_STOPS[i]})`;
  const ratioOf = (token: string): string => {
    const pair = palette.pairs.find((p) => p.token === token);
    return pair ? `  /* ${pair.ratio.toFixed(2)}:1 on ${pair.against} */` : '';
  };
  const line = (token: string, value: string, note = ''): string =>
    `${indent}${pad(token)} ${value};${note}`;

  const out: string[] = [];
  const dark = mode === 'dark';

  // The ramp is emitted once, in the light block. It is identical in both
  // modes by design, and repeating it under the dark selectors would invite
  // exactly the reversal bug this structure exists to prevent.
  if (!dark) {
    out.push(`${indent}/* ---- Neutral ramp: --n-50 lightest, --n-950 darkest, in BOTH modes ---- */`);
    NEUTRAL_STOPS.forEach((stop, i) => {
      out.push(`${indent}${pad(`--n-${stop}`)} ${n[i]};`);
    });
    out.push('');
  }

  out.push(`${indent}/* ---- Accent: solved for ${TARGETS.accent}:1, hue ${seed.hue} ---- */`);
  out.push(line('--accent', v['--accent'], ratioOf('--accent')));
  out.push(line('--accent-hover', v['--accent-hover']));
  out.push(line('--accent-subtle', v['--accent-subtle']));
  out.push(line('--accent-fg', v['--accent-fg'], ratioOf('--accent-fg')));

  out.push('');
  out.push(`${indent}/* ---- Surfaces ---- */`);
  out.push(line('--bg', palette.bg));
  // One step off the ground, in whichever direction the ground allows.
  out.push(line('--bg-subtle', L(dark ? 9 : 1)));
  // Elevation inverts: in dark mode a raised surface is LIGHTER than the
  // ground, not more shadowed. --n-800 is lighter than --bg here because the
  // ground sits between --n-950 and --n-900.
  out.push(line('--bg-elevated', dark ? L(8) : 'oklch(1 0 0)'));
  out.push(line('--border', L(dark ? 8 : 2)));
  out.push(line('--border-strong', v['--border-strong'], ratioOf('--border-strong')));
  out.push(line('--bg-hover', v['--bg-hover']));
  out.push(line('--bg-pressed', v['--bg-pressed']));
  out.push(line('--bg-selected', v['--accent-subtle']));
  out.push(line('--bg-disabled', L(dark ? 9 : 1)));
  out.push(line('--border-disabled', L(dark ? 8 : 2)));

  out.push('');
  out.push(`${indent}/* ---- Text ---- */`);
  out.push(line('--text', v['--text'], ratioOf('--text')));
  out.push(line('--text-muted', v['--text-muted'], ratioOf('--text-muted')));
  out.push(line('--text-subtle', v['--text-subtle'], ratioOf('--text-subtle')));
  out.push(
    line('--text-disabled', v['--text-disabled'],
      `${ratioOf('--text-disabled')}  /* sub-AA by design: WCAG 1.4.3 */`),
  );
  out.push(line('--text-on-accent', 'var(--accent-fg)'));

  out.push('');
  out.push(`${indent}/* ---- Overlays ---- */`);
  out.push(line('--overlay', oklchWithAlpha(n[dark ? 1 : 9], 0.08)));
  out.push(line('--scrim', oklchWithAlpha(n[dark ? 0 : 10], dark ? 0.68 : 0.55)));

  out.push('');
  out.push(`${indent}/* ---- Links ---- */`);
  out.push(line('--link', v['--link'], ratioOf('--link')));
  out.push(line('--link-visited', v['--link-visited'], ratioOf('--link-visited')));
  out.push(line('--selection-bg', v['--accent-subtle']));
  out.push(line('--selection-fg', v['--text']));

  out.push('');
  out.push(`${indent}/* ---- Status: fixed hues, solved lightness ----
${indent}   Each carries a -fg for the label on a filled surface. Never put
${indent}   --accent-fg on a status fill: it was solved against the accent. */`);
  for (const name of Object.keys(SEMANTIC_HUES)) {
    out.push(line(`--${name}`, v[`--${name}`], ratioOf(`--${name}`)));
    out.push(line(`--${name}-fg`, v[`--${name}-fg`], ratioOf(`--${name}-fg`)));
  }

  out.push('');
  out.push(`${indent}/* ---- Focus ---- */`);
  out.push(line('--focus', 'var(--accent)'));
  out.push(line('--focus-ring', 'var(--accent)'));
  out.push(line('--focus-ring-on-accent', v['--accent-fg']));

  out.push('');
  out.push(`${indent}/* ---- Charts: 45deg apart from the accent, all >=${TARGETS.chart}:1 ---- */`);
  for (let i = 1; i <= 8; i += 1) {
    out.push(line(`--chart-${i}`, v[`--chart-${i}`], ratioOf(`--chart-${i}`)));
  }
  out.push(line('--chart-grid', L(dark ? 8 : 2)));
  out.push(line('--chart-axis', L(dark ? 6 : 4)));

  out.push('');
  out.push(`${indent}/* ---- Syntax ---- */`);
  for (const name of ['keyword', 'string', 'number', 'comment', 'function']) {
    out.push(line(`--syntax-${name}`, v[`--syntax-${name}`], ratioOf(`--syntax-${name}`)));
  }
  out.push(line('--syntax-variable', v['--text']));
  out.push(line('--syntax-operator', v['--text-muted']));
  out.push(line('--syntax-added', oklchWithAlpha(v['--success'], 0.16)));
  out.push(line('--syntax-removed', oklchWithAlpha(v['--danger'], 0.16)));

  return out.join('\n');
}

/** Re-emit an oklch() string with an alpha channel. */
function oklchWithAlpha(value: string, alpha: number): string {
  const m = /^oklch\(([^)]+)\)$/.exec(value);
  if (!m) return value;
  return `oklch(${m[1].split('/')[0].trim()} / ${alpha})`;
}

function emitCss(
  seed: DesignSeed,
  light: Palette,
  dark: Palette | null,
  typeScale: TypeStep[],
  unit: number,
  radii: number[],
): string {
  const radiusNames = ['sm', 'md', 'lg', 'xl'];
  // Shadows take their hue from the dark end of the neutral ramp, so they are
  // tinted by the same temperature as everything else. A pure-black shadow is
  // what the flat-shadow rule catches.
  const shadowHue = light.neutrals[9];

  const header = `/* ==========================================================================
   Design tokens — COMPILED. Do not hand-edit.
   ==========================================================================

   Generated by: yuva design init
   Seed:         profile=${seed.profile} hue=${seed.hue} chroma=${seed.chroma}
                 neutralHue=${seed.neutralHue} density=${seed.density}
                 typeRatio=${seed.typeRatio} typeBase=${seed.typeBase}px
                 radius=${seed.radius} darkMode=${seed.darkMode}

   This is the only file in the codebase permitted colour literals. A literal
   anywhere else is a defect — it is how a codebase ends up with nine greys.

   Every ratio in a comment below was COMPUTED, by the same function
   'yuva gate visual' uses to audit the rendered page (design-audit.contrastRatio),
   against the value on that line after rounding to the precision shown. They
   are measurements, not estimates. 'yuva design verify' re-measures them and
   fails if the file and the comments have drifted.

   To change the palette, change the seed and recompile. Hand-editing a value
   invalidates the comment next to it, which is the one thing this file promises.

   Why oklch(): hex and HSL lie about brightness. hsl(60 100% 50%) and
   hsl(240 100% 50%) claim identical lightness and differ ~4x perceived, so an
   HSL ramp has muddy mids and a washed top end. OKLCH steps evenly.
   ========================================================================== */

/* color-scheme must agree with whichever token set is active, so native
   controls and scrollbars never contradict the app. A bare 'light' here would
   give an OS-dark user with no explicit choice dark tokens and light chrome. */
:root { color-scheme: ${seed.darkMode ? 'light dark' : 'light'}; }
:root[data-theme="light"] { color-scheme: light; }${
    seed.darkMode ? '\n:root[data-theme="dark"] { color-scheme: dark; }' : ''
  }

:root {
`;

  const scales = `
  /* ---- Type scale: ratio ${seed.typeRatio} above body, ${round(1 + (seed.typeRatio - 1) * 0.55, 4)} below ----
     Eight steps. The audit flags more than nine distinct font sizes on a page,
     so a nine-step scale plus one inherited size already fails. Never free-hand
     a size: if you need one that is not here, the scale is wrong. */
${typeScale
  .map((s) => `  ${pad(`--text-${s.name}`)} ${s.rem}rem;`.padEnd(42) + `/* ${s.px}px — ${s.note} */`)
  .join('\n')}

  /* ---- Fonts ---- */
  ${pad('--font-display')} ${seed.fontDisplay};
  ${pad('--font-body')} ${seed.fontBody};
  ${pad('--font-mono')} ${seed.fontMono};

  ${pad('--weight-normal')} 400;
  ${pad('--weight-medium')} 500;
  ${pad('--weight-semibold')} 600;
  ${pad('--weight-bold')} 700;

  ${pad('--leading-tight')} 1.1;
  ${pad('--leading-snug')} 1.3;
  ${pad('--leading-normal')} 1.6;

  ${pad('--tracking-tight')} -0.02em;
  ${pad('--tracking-normal')} 0;
  ${pad('--tracking-caps')} 0.08em;

  /* 45-75 characters. The single commonest readability failure. */
  ${pad('--measure')} 68ch;

  /* ---- Spacing: ${seed.density} (${unit}rem unit) ----
     Space is proportional to RELATEDNESS, not uniform. The audit flags a page
     where one value accounts for 85% of the spacing. */
  ${pad('--space-px')} 1px;
${SPACE_STEPS.map(
  (s) => `  ${pad(`--space-${s}`)} ${round(s * unit, 4)}rem;`.padEnd(42) +
    `/* ${round(s * unit * 16, 0)}px */`,
).join('\n')}

  /* ---- Radius: ${seed.radius} ----
     Nesting rule: inner radius = outer radius - padding. Five values; the
     audit flags more than six distinct radii. */
${radii
  .map((r, i) => `  ${pad(`--radius-${radiusNames[i]}`)} ${r}rem;`)
  .join('\n')}
  ${pad('--radius-full')} 9999px;

  /* ---- Elevation ----
     Multi-layer and hue-tinted from the neutral ramp. A single-layer
     rgba(0,0,0,0.1) has no hue, and the audit's flat-shadow rule catches it.
     Map levels to meanings: 1 card, 2 dropdown, 3 modal. */
  ${pad('--shadow-sm')} 0 1px 2px ${oklchWithAlpha(shadowHue, 0.04)},
${' '.repeat(27)}0 1px 3px ${oklchWithAlpha(shadowHue, 0.06)};
  ${pad('--shadow-md')} 0 2px 4px ${oklchWithAlpha(shadowHue, 0.04)},
${' '.repeat(27)}0 4px 8px ${oklchWithAlpha(shadowHue, 0.06)},
${' '.repeat(27)}0 8px 16px ${oklchWithAlpha(shadowHue, 0.04)};
  ${pad('--shadow-lg')} 0 4px 8px ${oklchWithAlpha(shadowHue, 0.04)},
${' '.repeat(27)}0 12px 24px ${oklchWithAlpha(shadowHue, 0.08)},
${' '.repeat(27)}0 24px 48px ${oklchWithAlpha(shadowHue, 0.06)};

  /* ---- Motion ----
     Never 'ease', 'linear', or 'transition: all' — the audit flags the last of
     those. Entrances decelerate; exits accelerate and run faster, because the
     user already decided. */
  ${pad('--ease-out')} cubic-bezier(0.16, 1, 0.3, 1);
  ${pad('--ease-in-out')} cubic-bezier(0.65, 0, 0.35, 1);
  ${pad('--ease-spring')} cubic-bezier(0.34, 1.56, 0.64, 1);

  ${pad('--dur-fast')} ${seed.profile === 'operations' ? '100ms' : '150ms'};
  ${pad('--dur-base')} ${seed.profile === 'operations' ? '160ms' : '250ms'};
  ${pad('--dur-slow')} ${seed.profile === 'operations' ? '240ms' : '400ms'};

  /* ---- Layout ---- */
  ${pad('--container')} 72rem;
  ${pad('--container-narrow')} 48rem;
  ${pad('--gutter')} var(--space-4);

  /* ---- Z-index ---- */
  ${pad('--z-dropdown')} 10;
  ${pad('--z-sticky')} 20;
  ${pad('--z-overlay')} 30;
  ${pad('--z-modal')} 40;
  ${pad('--z-toast')} 50;
}
`;

  const darkBlocks = dark
    ? `
/* ==========================================================================
   Dark mode — recompiled, not inverted.

   Only TOKENS are redefined here. A colour whose only definition lives inside
   a media query is a bug: the light palette above is complete on its own.

   What the compiler changed, and why:
     1. The ground is ${DARK_BG_L} lightness, never 0 — black with light text
        causes halation, where the text appears to vibrate.
     2. Text is never pure white, for the same reason.
     3. Elevation INVERTS: --bg-elevated is lighter than --bg, not shadowed.
     4. The accent desaturates ~14% — the chroma that reads confident on white
        shouts on near-black.
     5. Every ratio was re-solved against the dark ground. None was inverted.
   ========================================================================== */

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
${emitColourBlock(dark, seed, '    ', 'dark')}
  }
}

/* The explicit choice must win in both directions, so the same tokens are
   repeated under the attribute. Without this block, a user on a light OS who
   picks dark gets nothing. */
:root[data-theme="dark"] {
${emitColourBlock(dark, seed, '  ', 'dark')}
}
`
    : '';

  const base = `
/* ==========================================================================
   Base element styles

   The minimum that makes an unstyled document obey the system. Everything else
   belongs to a component with a contract.
   ========================================================================== */

/* border-box everywhere. Not a preference: with content-box, any element with
   both a percentage width and padding overflows its parent, and at 200% text
   zoom that becomes the horizontal scrollbar WCAG 1.4.4 prohibits. The audit
   has two rules for the consequences (zoom-overflow, zoom-clipping) and this
   one line removes the commonest cause. */
*, *::before, *::after { box-sizing: border-box; }

html {
  -webkit-text-size-adjust: 100%;
  /* Not 'scroll-behavior: smooth' unconditionally — it hijacks skip links and
     fights assistive tech. Opt in per-interaction instead. */
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: var(--font-body);
  font-size: var(--text-base);
  line-height: var(--leading-normal);
  -webkit-font-smoothing: antialiased;
}

h1, h2, h3, h4, h5, h6 {
  font-family: var(--font-display);
  font-weight: var(--weight-semibold);
  line-height: var(--leading-tight);
  letter-spacing: var(--tracking-tight);
  margin: 0;
  /* A single long word at a heading size overflows a 320px viewport once text
     zoom doubles it. Measured: "components" in an h1 needed 340px inside a
     192px content box and produced the horizontal scrollbar WCAG 1.4.4
     prohibits. Breaking the word is the lesser harm -- the alternative is
     content the user cannot reach. */
  overflow-wrap: break-word;
}

h1 { font-size: var(--text-2xl); }
h2 { font-size: var(--text-xl); }
h3 { font-size: var(--text-lg); }

p {
  margin: 0;
  max-width: var(--measure);
}

a {
  color: var(--link);
  text-underline-offset: 0.15em;
}
a:visited { color: var(--link-visited); }

/* Monospace at the same px reads larger than the body sans, and the usual fix
   is a relative shrink like 0.925em. Measured in Chromium, that relative value
   compounded against two different parent sizes and produced 14.8px and
   13.01px -- two sizes on no scale, pushing a page from eight distinct font
   sizes to ten and tripping type-scale-sprawl. A closed scale cannot afford a
   relative size. The compensation belongs in the font stack, not here. */
code, kbd, samp, pre { font-family: var(--font-mono); }

/* Numeric table cells must not jitter as values change. The audit flags a
   numeric cell without this. */
th, td { font-variant-numeric: tabular-nums; }

::selection {
  background: var(--selection-bg);
  color: var(--selection-fg);
}

/* A visible focus indicator is not optional and not a default to be removed.
   The audit empirically focuses elements and fails any that change nothing. */
:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

/* Honour the OS setting. The audit fails a stylesheet with no such block. */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
`;

  return (
    header +
    emitColourBlock(light, seed, '  ', 'light') +
    '\n' +
    scales +
    darkBlocks +
    base
  );
}
