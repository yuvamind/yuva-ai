/**
 * Detect what a project's UI is actually built with.
 *
 * `yuva ui add` emits source into someone else's repo, so guessing wrong is
 * worse than not running: a .tsx file in a Vue project, or Tailwind classes in
 * a project with no Tailwind, is noise the user has to clean up. Everything
 * here is therefore read from evidence on disk, and anything not found is
 * reported as unknown rather than defaulted silently.
 *
 * The detection is deliberately cheap -- one package.json, a handful of
 * existsSync calls, one shallow glob for CSS Modules. It runs on every
 * `yuva ui` invocation, so it cannot walk the tree.
 */

import fs from 'fs';
import path from 'path';

/** The component language a renderer emits. */
export type Framework = 'react' | 'vue' | 'svelte' | 'solid' | 'html';

/** How component styles are written. */
export type Styling =
  | 'tailwind4'
  | 'tailwind3'
  | 'css-modules'
  | 'plain-css'
  | 'vanilla-extract'
  | 'css-in-js';

/** The build tool, which decides where files live and how CSS is imported. */
export type Meta = 'next' | 'nuxt' | 'sveltekit' | 'astro' | 'remix' | 'vite' | 'none';

export interface UiTarget {
  framework: Framework;
  /** False when no framework dependency was found at all. */
  frameworkDetected: boolean;
  styling: Styling;
  stylingDetected: boolean;
  meta: Meta;
  typescript: boolean;
  /**
   * Whether the `e2e` behaviour-test framework is available.
   *
   * Checked because a generated test imports from `e2e`, and in a project
   * without it that import does not resolve -- which makes every fixture
   * parameter an implicit any and fails the user's own typecheck. Emitting a
   * file that breaks someone's build is not an acceptable side effect of
   * adding a button.
   */
  e2eAvailable: boolean;
  /** Directory components should be written to, relative to the project root. */
  componentDir: string;
  /** True when that directory already exists, so we are joining a convention. */
  componentDirExisted: boolean;
  /** Human-readable reasons, one per decision. Printed by `yuva ui detect`. */
  evidence: string[];
}

interface Pkg {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

function readDeps(targetDir: string): Record<string, string> {
  const file = path.join(targetDir, 'package.json');
  if (!fs.existsSync(file)) return {};
  try {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8')) as Pkg;
    return { ...pkg.peerDependencies, ...pkg.devDependencies, ...pkg.dependencies };
  } catch {
    return {};
  }
}

/**
 * Leading integer of a semver range.
 *
 * Tailwind 4 moved theming from a JS config object to a CSS `@theme` block, so
 * emitting a v3 config into a v4 project produces a file Tailwind ignores
 * entirely -- silently, with the component falling back to default utilities.
 * The major version is the whole decision, which is why a range like
 * "^4.0.0-beta.8" has to parse.
 */
function major(range: string | undefined): number | null {
  if (!range) return null;
  const m = /(\d+)/.exec(range.replace(/^[\^~>=<\s]+/, ''));
  return m ? Number(m[1]) : null;
}

const exists = (targetDir: string, rel: string): boolean =>
  fs.existsSync(path.join(targetDir, rel));

/** Is there at least one `*.module.css` under a likely source root? */
function hasCssModules(targetDir: string): boolean {
  const roots = ['src', 'app', 'components', 'src/components', 'app/components'];
  for (const root of roots) {
    const dir = path.join(targetDir, root);
    if (!fs.existsSync(dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (entry.isFile() && entry.name.endsWith('.module.css')) return true;
      // One level deeper only: components are conventionally one dir down, and
      // a full walk would make this too slow to run on every invocation.
      if (entry.isDirectory()) {
        try {
          const nested = fs.readdirSync(path.join(dir, entry.name));
          if (nested.some((f) => f.endsWith('.module.css'))) return true;
        } catch {
          /* unreadable subdirectory is not evidence either way */
        }
      }
    }
  }
  return false;
}

function detectFramework(
  deps: Record<string, string>,
  evidence: string[],
): { framework: Framework; detected: boolean } {
  const candidates: Array<[string, Framework]> = [
    ['react', 'react'],
    ['vue', 'vue'],
    ['svelte', 'svelte'],
    ['solid-js', 'solid'],
  ];
  for (const [dep, framework] of candidates) {
    if (deps[dep]) {
      evidence.push(`framework ${framework}: ${dep}@${deps[dep]} in package.json`);
      return { framework, detected: true };
    }
  }
  evidence.push('framework html: no react, vue, svelte or solid-js dependency found');
  return { framework: 'html', detected: false };
}

function detectMeta(deps: Record<string, string>, evidence: string[]): Meta {
  const candidates: Array<[string, Meta]> = [
    ['next', 'next'],
    ['nuxt', 'nuxt'],
    ['@sveltejs/kit', 'sveltekit'],
    ['astro', 'astro'],
    ['@remix-run/react', 'remix'],
    ['vite', 'vite'],
  ];
  for (const [dep, meta] of candidates) {
    if (deps[dep]) {
      evidence.push(`build ${meta}: ${dep}@${deps[dep]}`);
      return meta;
    }
  }
  evidence.push('build none: no recognised build tool');
  return 'none';
}

function detectStyling(
  targetDir: string,
  deps: Record<string, string>,
  meta: Meta,
  evidence: string[],
): { styling: Styling; detected: boolean } {
  const tw = major(deps.tailwindcss);
  if (tw !== null) {
    const styling: Styling = tw >= 4 ? 'tailwind4' : 'tailwind3';
    evidence.push(`styling ${styling}: tailwindcss@${deps.tailwindcss}`);
    return { styling, detected: true };
  }
  if (deps['@vanilla-extract/css']) {
    evidence.push('styling vanilla-extract: @vanilla-extract/css dependency');
    return { styling: 'vanilla-extract', detected: true };
  }
  if (deps['styled-components'] || deps['@emotion/react'] || deps['@stitches/react']) {
    evidence.push('styling css-in-js: a runtime CSS library is a dependency');
    return { styling: 'css-in-js', detected: true };
  }
  if (hasCssModules(targetDir)) {
    evidence.push('styling css-modules: found a *.module.css file');
    return { styling: 'css-modules', detected: true };
  }
  // Next and Vite both support CSS Modules with no configuration, so it is the
  // safer default there than a global stylesheet: a global class name from a
  // generated component can collide with the app's own.
  if (meta === 'next' || meta === 'vite' || meta === 'remix') {
    evidence.push(`styling css-modules: assumed, ${meta} supports it with no config`);
    return { styling: 'css-modules', detected: false };
  }
  evidence.push('styling plain-css: no styling library or convention found');
  return { styling: 'plain-css', detected: false };
}

/**
 * Where components belong.
 *
 * An existing directory always wins over a convention. Scattering generated
 * components into a second location is how a codebase ends up with two
 * component folders and no rule about which to use.
 */
function detectComponentDir(
  targetDir: string,
  framework: Framework,
  meta: Meta,
  evidence: string[],
): { componentDir: string; existed: boolean } {
  const known = [
    'src/components',
    'app/components',
    'components',
    'src/lib/components',
    'src/ui',
    'app/ui',
  ];
  for (const dir of known) {
    if (exists(targetDir, dir)) {
      evidence.push(`components ${dir}: directory already exists`);
      return { componentDir: dir, existed: true };
    }
  }

  let fallback = 'src/components';
  if (meta === 'sveltekit') fallback = 'src/lib/components';
  else if (meta === 'next') fallback = exists(targetDir, 'app') ? 'app/components' : 'components';
  else if (meta === 'nuxt') fallback = 'components';
  else if (framework === 'html') fallback = 'components';

  evidence.push(`components ${fallback}: convention for ${meta === 'none' ? framework : meta}`);
  return { componentDir: fallback, existed: false };
}

/** Inspect a project and report what `yuva ui` would emit into it. */
export function detectTarget(targetDir = process.cwd()): UiTarget {
  const evidence: string[] = [];
  const deps = readDeps(targetDir);

  const { framework, detected: frameworkDetected } = detectFramework(deps, evidence);
  const meta = detectMeta(deps, evidence);
  const { styling, detected: stylingDetected } = detectStyling(targetDir, deps, meta, evidence);

  const hasTsconfig = exists(targetDir, 'tsconfig.json');
  const typescript = hasTsconfig || Boolean(deps.typescript);
  evidence.push(
    typescript
      ? `typescript yes: ${hasTsconfig ? 'tsconfig.json present' : 'typescript is a dependency'}`
      : 'typescript no: no tsconfig.json and no typescript dependency',
  );

  // Both signals matter: declared in package.json means `yuva e2e` can install
  // it, actually present in node_modules means the import resolves right now.
  const e2eDeclared = Boolean(deps.e2e);
  const e2eInstalled = exists(targetDir, path.join('node_modules', 'e2e'));
  const e2eAvailable = e2eDeclared || e2eInstalled;
  evidence.push(
    e2eAvailable
      ? `e2e yes: ${e2eInstalled ? 'installed in node_modules' : 'declared in package.json'}`
      : 'e2e no: behaviour tests would not compile, so they are skipped',
  );

  const { componentDir, existed } = detectComponentDir(targetDir, framework, meta, evidence);

  return {
    framework,
    frameworkDetected,
    styling,
    stylingDetected,
    meta,
    typescript,
    e2eAvailable,
    componentDir,
    componentDirExisted: existed,
    evidence,
  };
}

/** File extension for a component in this target. */
export function componentExtension(target: UiTarget): string {
  switch (target.framework) {
    case 'react':
    case 'solid':
      return target.typescript ? '.tsx' : '.jsx';
    case 'vue':
      return '.vue';
    case 'svelte':
      return '.svelte';
    case 'html':
      return '.html';
  }
}

/** Which renderers exist today. The command refuses the rest rather than guessing. */
export const SUPPORTED_FRAMEWORKS: Framework[] = ['react'];
