/**
 * `yuva design` — compile, inspect and verify a project's token system.
 *
 * This is the generative counterpart to `yuva gate visual`. The gate renders a
 * page and reports what fails; this command produces a token file whose values
 * were solved so that six of those rules cannot fail. The two share one
 * definition of "passes": `design-audit.contrastRatio`.
 *
 * Subcommands:
 *   init     compile a seed into tokens.css + a record + a contract
 *   verify   re-measure the file on disk and detect hand-edits
 *   show     print the solved palette without writing anything
 *   preview  emit a fixture page so the gate has a real surface to audit
 *
 * All filesystem work lives here. `lib/design-compiler.ts` stays pure.
 */

import fs from 'fs';
import path from 'path';

import { parseFlags } from '../arg-utils';
import { box, log, table } from '../colors';
import { contrastRatio } from '../design-audit';
import { compile, hexToOklch, resolveTokenFromCss } from '../design-compiler';
import type {
  ChromaLevel,
  CompiledSystem,
  ContrastPair,
  Density,
  DesignSeed,
  Profile,
  RadiusStyle,
} from '../design-compiler';
import { buildPreview } from '../design-preview';
import * as P from '../paths';

/** Where the seed and the measured ratios are kept, for `verify`. */
const RECORD_FILE = path.join('docs', 'design-tokens.json');

interface Record_ {
  version: 1;
  generatedAt: string;
  tokensPath: string;
  seed: DesignSeed;
  pairs: ContrastPair[];
}

const PROFILES: Profile[] = ['operations', 'marketing', 'consumer'];
const CHROMAS: ChromaLevel[] = ['muted', 'balanced', 'vivid'];
const DENSITIES: Density[] = ['compact', 'default', 'comfortable'];
const RADII: RadiusStyle[] = ['sharp', 'soft', 'round'];

const BOOLEAN_FLAGS = ['force', 'no-dark', 'json', 'quiet'];

function designCommand(args: string[] = [], targetDir = process.cwd()): unknown {
  const { positional, flags } = parseFlags(args, { booleans: BOOLEAN_FLAGS });
  const subcommand = positional[0] || 'show';

  switch (subcommand) {
    case 'init':
      return initDesign(targetDir, flags);
    case 'verify':
      return verifyDesign(targetDir);
    case 'preview':
      return previewDesign(targetDir, flags);
    case 'show':
      return showDesign(targetDir, flags);
    default:
      log(`Unknown subcommand: ${subcommand}`, 'red');
      usage();
      process.exitCode = 1;
      return null;
  }
}

function usage(): void {
  log('');
  log('  yuva design init      Compile a token system and write it', 'bright');
  log('  yuva design show      Print the solved palette, write nothing');
  log('  yuva design verify    Re-measure tokens.css and detect hand-edits');
  log('  yuva design preview   Emit a fixture page for `yuva gate visual`');
  log('');
  log('  Seed flags:', 'bright');
  log('    --hue <0-359>          Accent hue in OKLCH degrees');
  log('    --from <#hex>          Derive the hue and chroma from a brand colour');
  log('    --chroma <level>       muted | balanced | vivid');
  log('    --neutral-hue <0-359>  Grey temperature (defaults to --hue)');
  log('    --profile <name>       operations | marketing | consumer');
  log('    --density <level>      compact | default | comfortable');
  log('    --ratio <n>            Type scale ratio, e.g. 1.2 or 1.25');
  log('    --base <px>            Body font size in px (default 16)');
  log('    --radius <style>       sharp | soft | round');
  log('    --no-dark              Skip the dark-mode blocks');
  log('    --out <path>           Token file path (default from the contract)');
  log('    --force                Overwrite an existing token file');
  log('');
}

/* ==========================================================================
   Seed assembly
   ========================================================================== */

type Flags = Record<string, string | true>;

const str = (flags: Flags, key: string): string | null => {
  const v = flags[key];
  return typeof v === 'string' ? v : null;
};

function oneOf<T extends string>(
  value: string | null,
  allowed: T[],
  label: string,
): T | null {
  if (value === null) return null;
  if ((allowed as string[]).includes(value)) return value as T;
  throw new Error(`--${label} must be one of: ${allowed.join(', ')} (got "${value}")`);
}

/**
 * Build a seed from flags, falling back to the recorded seed when one exists.
 *
 * Falling back to the record rather than to DEFAULT_SEED is what makes
 * `yuva design init --density compact` a one-flag adjustment instead of a
 * silent reset of every other choice to the default orange.
 */
function seedFromFlags(targetDir: string, flags: Flags): Partial<DesignSeed> {
  const existing = readRecord(targetDir);
  const seed: Partial<DesignSeed> = existing ? { ...existing.seed } : {};

  const from = str(flags, 'from');
  if (from) {
    const o = hexToOklch(from);
    if (!o) throw new Error(`--from must be a hex colour like #c04524 (got "${from}")`);
    seed.hue = o.H;
    seed.neutralHue = o.H;
    // Map the brand's own chroma onto the nearest level rather than inventing
    // a continuous value: the three levels are what the solver's fallbacks and
    // the warning thresholds are calibrated against.
    seed.chroma = o.C < 0.07 ? 'muted' : o.C < 0.15 ? 'balanced' : 'vivid';
    log(`  Derived from ${from}: hue ${o.H}, chroma ${seed.chroma} (measured ${o.C})`, 'dim');
  }

  const hue = str(flags, 'hue');
  if (hue !== null) {
    const n = Number(hue);
    if (!Number.isFinite(n)) throw new Error(`--hue must be a number (got "${hue}")`);
    seed.hue = n;
    if (str(flags, 'neutral-hue') === null && !from) seed.neutralHue = n;
  }

  const neutralHue = str(flags, 'neutral-hue');
  if (neutralHue !== null) {
    const n = Number(neutralHue);
    if (!Number.isFinite(n)) throw new Error(`--neutral-hue must be a number`);
    seed.neutralHue = n;
  }

  const chroma = oneOf(str(flags, 'chroma'), CHROMAS, 'chroma');
  if (chroma) seed.chroma = chroma;
  const profile = oneOf(str(flags, 'profile'), PROFILES, 'profile');
  if (profile) seed.profile = profile;
  const density = oneOf(str(flags, 'density'), DENSITIES, 'density');
  if (density) seed.density = density;
  const radius = oneOf(str(flags, 'radius'), RADII, 'radius');
  if (radius) seed.radius = radius;

  const ratio = str(flags, 'ratio');
  if (ratio !== null) {
    const n = Number(ratio);
    if (!Number.isFinite(n) || n <= 1 || n > 2) {
      throw new Error(`--ratio must be between 1 and 2 (got "${ratio}")`);
    }
    seed.typeRatio = n;
  }

  const base = str(flags, 'base');
  if (base !== null) {
    const n = Number(base);
    if (!Number.isFinite(n) || n < 12 || n > 24) {
      throw new Error(`--base must be between 12 and 24 px (got "${base}")`);
    }
    seed.typeBase = n;
  }

  if (flags['no-dark'] === true) seed.darkMode = false;

  // An operations console is dense by default. Only when the caller has not
  // said otherwise, and only on a first compile -- never overriding a recorded
  // choice, which would make the flag unstickable.
  if (seed.profile === 'operations' && !existing && str(flags, 'density') === null) {
    seed.density = 'compact';
  }

  return seed;
}

/* ==========================================================================
   Paths
   ========================================================================== */

interface ContractShape {
  version?: number;
  paths?: Record<string, string>;
  tokens?: { semantic?: string[]; primitive?: string[]; scales?: { spacing?: string[] } };
  uiSource?: string[];
  exclude?: string[];
  profile?: string;
  components?: unknown[];
  [key: string]: unknown;
}

function readContract(targetDir: string): ContractShape | null {
  const file = P.designContractFile(targetDir);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as ContractShape;
  } catch {
    return null;
  }
}

function readRecord(targetDir: string): Record_ | null {
  const file = path.join(targetDir, RECORD_FILE);
  if (!fs.existsSync(file)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Record_;
    return parsed && parsed.seed ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Where tokens.css belongs.
 *
 * The contract wins when it declares a path, because every other agent and the
 * design-contract lint already read it from there; a second source of truth is
 * how the lint ends up scanning the token file it is supposed to exempt. With
 * no contract, the framework decides the convention.
 */
function resolveTokensPath(targetDir: string, flags: Flags): string {
  const out = str(flags, 'out');
  if (out) return out;

  const contract = readContract(targetDir);
  const declared = contract?.paths?.tokens;
  if (declared) return declared;

  const record = readRecord(targetDir);
  if (record?.tokensPath) return record.tokensPath;

  const pkgFile = path.join(targetDir, 'package.json');
  let deps: Record<string, string> = {};
  if (fs.existsSync(pkgFile)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      deps = { ...pkg.dependencies, ...pkg.devDependencies };
    } catch {
      /* an unreadable package.json just means no hint */
    }
  }

  if (deps.next) {
    return fs.existsSync(path.join(targetDir, 'app')) ? 'app/tokens.css' : 'styles/tokens.css';
  }
  if (deps.nuxt) return 'assets/css/tokens.css';
  if (fs.existsSync(path.join(targetDir, 'src'))) return 'src/styles/tokens.css';
  return 'styles/tokens.css';
}

function writeFile(targetDir: string, rel: string, contents: string): void {
  const abs = path.join(targetDir, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, contents);
}

/* ==========================================================================
   init
   ========================================================================== */

function initDesign(targetDir: string, flags: Flags): unknown {
  box('Compile Design Tokens');

  let seedInput: Partial<DesignSeed>;
  try {
    seedInput = seedFromFlags(targetDir, flags);
  } catch (err) {
    log(`\n${(err as Error).message}\n`, 'red');
    process.exitCode = 1;
    return null;
  }

  const tokensPath = resolveTokensPath(targetDir, flags);
  const abs = path.join(targetDir, tokensPath);
  const exists = fs.existsSync(abs);
  const force = flags.force === true;

  // ABSOLUTE RULE 1: never overwrite existing work without being asked. A
  // compiled file is safe to replace (it is reproducible from the seed); a
  // hand-written one is not, and the record is how we tell them apart.
  if (exists && !force) {
    const current = fs.readFileSync(abs, 'utf8');
    const wasCompiled = current.includes('Design tokens — COMPILED');
    log(`\n  ${tokensPath} already exists.\n`, 'yellow');
    if (wasCompiled) {
      log('  It was compiled by this command, so recompiling is safe:', 'dim');
      log(`    yuva design init --force\n`);
    } else {
      log('  It was NOT compiled by this command — it may be hand-written.', 'dim');
      log('  Review it first, then either:', 'dim');
      log(`    yuva design init --force          overwrite it`);
      log(`    yuva design init --out <path>     compile somewhere else\n`);
    }
    process.exitCode = 1;
    return null;
  }

  let system: CompiledSystem;
  try {
    system = compile(seedInput);
  } catch (err) {
    log(`\n  Compile failed: ${(err as Error).message}\n`, 'red');
    process.exitCode = 1;
    return null;
  }

  writeFile(targetDir, tokensPath, system.css);

  const record: Record_ = {
    version: 1,
    generatedAt: new Date().toISOString(),
    tokensPath,
    seed: system.seed,
    pairs: system.pairs,
  };
  writeFile(targetDir, RECORD_FILE, `${JSON.stringify(record, null, 2)}\n`);

  const contractAction = updateContract(targetDir, system, tokensPath);

  log(`  Wrote ${tokensPath}`, 'green');
  log(`  Wrote ${RECORD_FILE}`, 'green');
  log(`  ${contractAction}`, 'green');
  log('');

  printSeed(system);
  printPalette(system, 'light');
  printWarnings(system);

  const solved = system.pairs.length;
  log(`  ${solved} contrast pairs solved and measured, none estimated.`, 'bright');
  log('');
  log('  Next:', 'bright');
  log('    yuva design preview     emit a fixture page exercising every token');
  log('    yuva gate visual        render it and audit the result');
  log('    yuva design verify      re-measure the file and detect hand-edits');
  log('');

  return system;
}

/**
 * Write the token names into `docs/design-contract.json`.
 *
 * This is the handoff that makes the design-contract lint correct. Without it
 * the lint has no list of semantic tokens, so `undeclared-token` fires on every
 * `var()` in correct code and `primitive-token` fires on none of the wrong ones.
 * An existing contract is MERGED, never replaced: its component inventory and
 * uiSource globs are the project's, not the compiler's.
 */
function updateContract(
  targetDir: string,
  system: CompiledSystem,
  tokensPath: string,
): string {
  const file = P.designContractFile(targetDir);
  const existing = readContract(targetDir);
  const fresh = existing === null;

  const contract: ContractShape = existing ?? {
    version: 1,
    paths: {
      tokens: tokensPath,
      productBrief: 'docs/product-brief.md',
      designBrief: 'docs/design-brief.md',
      contracts: 'docs/components',
    },
    uiSource: ['src/**/*.{ts,tsx,js,jsx,vue,svelte}', 'src/**/*.{css,scss}'],
    exclude: [],
    components: [],
    a11y: { target: 'WCAG 2.2 AA', exceptions: [] },
  };

  contract.version = 1;
  contract.paths = { ...contract.paths, tokens: tokensPath };
  contract.profile = system.seed.profile;
  contract.tokens = {
    ...contract.tokens,
    semantic: system.semanticTokens,
    primitive: system.primitiveTokens,
    scales: { ...contract.tokens?.scales, spacing: system.spacingScale },
  };

  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(contract, null, 2)}\n`);

  const rel = path.relative(targetDir, file).split(path.sep).join('/');
  return fresh ? `Wrote ${rel}` : `Updated ${rel} (token names, profile; inventory kept)`;
}

/* ==========================================================================
   show
   ========================================================================== */

function showDesign(targetDir: string, flags: Flags): unknown {
  let system: CompiledSystem;
  try {
    system = compile(seedFromFlags(targetDir, flags));
  } catch (err) {
    log(`\n${(err as Error).message}\n`, 'red');
    process.exitCode = 1;
    return null;
  }

  if (flags.json === true) {
    log(JSON.stringify({ seed: system.seed, pairs: system.pairs, warnings: system.warnings }, null, 2));
    return system;
  }

  box('Solved Design Tokens (nothing written)');
  printSeed(system);
  printPalette(system, 'light');
  if (system.seed.darkMode) printPalette(system, 'dark');
  printWarnings(system);
  log('  Write it with: yuva design init\n', 'dim');
  return system;
}

function printSeed(system: CompiledSystem): void {
  const s = system.seed;
  log('  Seed', 'bright');
  table(
    ['Input', 'Value'],
    [
      ['profile', s.profile],
      ['hue', String(s.hue)],
      ['chroma', s.chroma],
      ['neutralHue', String(s.neutralHue)],
      ['density', s.density],
      ['typeRatio', String(s.typeRatio)],
      ['typeBase', `${s.typeBase}px`],
      ['radius', s.radius],
      ['darkMode', String(s.darkMode)],
    ],
  );
  log('');
}

function printPalette(system: CompiledSystem, mode: 'light' | 'dark'): void {
  const pairs = system.pairs.filter((p) => p.mode === mode);
  if (pairs.length === 0) return;
  log(`  ${mode === 'light' ? 'Light' : 'Dark'} — measured, not estimated`, 'bright');
  table(
    ['Token', 'Value', 'On', 'Ratio', 'Target'],
    pairs.map((p) => [
      p.token,
      p.value,
      p.against,
      `${p.ratio.toFixed(2)}:1`,
      `${p.target}:1${p.ratio < p.target ? ' MISS' : ''}`,
    ]),
  );
  log('');
}

function printWarnings(system: CompiledSystem): void {
  if (system.warnings.length === 0) return;
  log('  Warnings', 'yellow');
  for (const w of system.warnings) log(`    - ${w}`, 'yellow');
  log('');
}

/* ==========================================================================
   verify
   ========================================================================== */

interface VerifyResult {
  passed: boolean;
  drifted: boolean;
  failures: Array<{ token: string; mode: 'light' | 'dark'; got: number | null; want: number }>;
}

/**
 * Two independent checks, because they catch different mistakes.
 *
 *   1. DRIFT — recompile the recorded seed and compare to the file on disk. A
 *      difference means somebody hand-edited a compiled file, which silently
 *      invalidates every ratio in its comments.
 *   2. MEASUREMENT — resolve each recorded token out of the file on disk and
 *      re-measure it. This is the check that still works when the file was
 *      edited deliberately: the guarantee is about the values, not the process.
 *
 * Check 2 alone would pass a file whose comments all lie by a hair. Check 1
 * alone would pass a file nobody touched but whose compiler had a bug.
 */
function verifyDesign(targetDir: string): VerifyResult {
  box('Verify Design Tokens');

  const record = readRecord(targetDir);
  if (!record) {
    log(`\n  No ${RECORD_FILE}. Nothing to verify.`, 'yellow');
    log('  Compile a token system first: yuva design init\n', 'dim');
    process.exitCode = 1;
    return { passed: false, drifted: false, failures: [] };
  }

  const abs = path.join(targetDir, record.tokensPath);
  if (!fs.existsSync(abs)) {
    log(`\n  ${record.tokensPath} is recorded but missing from disk.\n`, 'red');
    process.exitCode = 1;
    return { passed: false, drifted: false, failures: [] };
  }

  const onDisk = fs.readFileSync(abs, 'utf8');
  const result: VerifyResult = { passed: true, drifted: false, failures: [] };

  // 1. Drift.
  let expected: string;
  try {
    expected = compile(record.seed).css;
  } catch (err) {
    log(`\n  The recorded seed no longer compiles: ${(err as Error).message}\n`, 'red');
    process.exitCode = 1;
    return { passed: false, drifted: true, failures: [] };
  }

  if (normalise(expected) !== normalise(onDisk)) {
    result.drifted = true;
    const changed = countChangedLines(expected, onDisk);
    log(`\n  DRIFT: ${record.tokensPath} differs from its seed on ${changed} line(s).`, 'yellow');
    log('  A compiled token file that was hand-edited no longer matches the', 'dim');
    log('  ratios in its own comments. Either fold the change into the seed', 'dim');
    log('  and recompile, or accept the file and re-record it:', 'dim');
    log('    yuva design init --force\n');
  } else {
    log(`\n  No drift — ${record.tokensPath} matches its seed exactly.`, 'green');
  }

  // 2. Measurement, against the file on disk.
  for (const pair of record.pairs) {
    const fg = resolveTokenFromCss(onDisk, pair.token, pair.mode);
    const bg = resolveTokenFromCss(onDisk, pair.against, pair.mode);
    if (fg === null || bg === null) {
      result.failures.push({ token: pair.token, mode: pair.mode, got: null, want: pair.target });
      continue;
    }
    const ratio = contrastRatio(fg, bg);
    if (ratio === null || ratio < pair.target - 0.01) {
      result.failures.push({
        token: pair.token,
        mode: pair.mode,
        got: ratio === null ? null : Math.round(ratio * 100) / 100,
        want: pair.target,
      });
    }
  }

  if (result.failures.length === 0) {
    log(`  All ${record.pairs.length} recorded pairs re-measured and hold.`, 'green');
  } else {
    log(`  ${result.failures.length} pair(s) no longer meet their target:`, 'red');
    table(
      ['Token', 'Mode', 'Measured', 'Required'],
      result.failures.map((f) => [
        f.token,
        f.mode,
        f.got === null ? 'unresolvable' : `${f.got}:1`,
        `${f.want}:1`,
      ]),
    );
  }

  result.passed = result.failures.length === 0 && !result.drifted;
  log('');
  if (!result.passed) process.exitCode = 1;
  return result;
}

/** Ignore line endings and the generation timestamp when diffing. */
function normalise(css: string): string {
  return css.replace(/\r\n/g, '\n').trimEnd();
}

function countChangedLines(a: string, b: string): number {
  const left = normalise(a).split('\n');
  const right = normalise(b).split('\n');
  let changed = Math.abs(left.length - right.length);
  for (let i = 0; i < Math.min(left.length, right.length); i += 1) {
    if (left[i] !== right[i]) changed += 1;
  }
  return changed;
}

/* ==========================================================================
   preview
   ========================================================================== */

/**
 * Emit a fixture page.
 *
 * `yuva gate visual` renders whatever the dev server serves. Its own header
 * admits that if the app shows an empty shell, it audits an empty shell -- so
 * on a new project the gate passes because there is nothing to fail. A fixture
 * page that exercises every token and all five data states turns the gate into
 * a real check from the first commit, before a single feature exists.
 */
function previewDesign(targetDir: string, flags: Flags): unknown {
  box('Design Preview Fixture');

  const record = readRecord(targetDir);
  if (!record) {
    log(`\n  No ${RECORD_FILE}. Compile a token system first:`, 'yellow');
    log('    yuva design init\n', 'dim');
    process.exitCode = 1;
    return null;
  }

  const out = str(flags, 'out') ?? path.join('docs', 'design-preview.html');
  const abs = path.join(targetDir, out);
  if (fs.existsSync(abs) && flags.force !== true) {
    const current = fs.readFileSync(abs, 'utf8');
    if (!current.includes('yuva design preview')) {
      log(`\n  ${out} exists and was not generated here. Use --force to replace it.\n`, 'yellow');
      process.exitCode = 1;
      return null;
    }
  }

  // The page links the token file by relative path so it renders the real
  // thing. Inlining a copy would let the preview drift from what ships.
  const tokensHref = path
    .relative(path.dirname(abs), path.join(targetDir, record.tokensPath))
    .split(path.sep)
    .join('/');

  const html = buildPreview({ seed: record.seed, pairs: record.pairs, tokensHref });
  writeFile(targetDir, out, html);

  log(`\n  Wrote ${out}`, 'green');
  log(`  Links ${tokensHref} — the real token file, not a copy, so it cannot drift.`, 'dim');
  log('');
  log('  It exercises every semantic token, both scales, and all five data', 'dim');
  log('  states, so the audit has a real surface before any feature exists.', 'dim');
  log('');
  log('  Serve it over HTTP to audit it:', 'bright');
  log('    npx serve .      then open /' + out.split(path.sep).join('/'));
  log('');
  // Learned the hard way: over file:// Chromium treats the stylesheet as
  // opaque-origin, so the CSSOM walk behind the no-reduced-motion rule throws
  // and the rule reports a false positive on a page that is actually correct.
  log('  Opening it as a file:// URL renders correctly but MIS-AUDITS: Chromium', 'yellow');
  log('  blocks CSSOM access to a file:// stylesheet, so the reduced-motion rule', 'yellow');
  log('  reports a false failure. Audit it over HTTP or not at all.', 'yellow');
  log('');
  log('  To make it part of the gate, add its route to visual.routes in', 'dim');
  log('  .yuva/config.json. For a Vite app, --out public/design-preview.html', 'dim');
  log('  puts it where the dev server already serves it.', 'dim');
  log('');
  return { out, tokensHref };
}

export = designCommand;
