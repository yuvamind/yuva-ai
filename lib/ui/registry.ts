/**
 * The component registry, and the emitter that turns one spec into files.
 *
 * Pure: it returns a list of {path, contents} and writes nothing. The command
 * owns the filesystem, so the whole emission can be tested without a temp dir
 * and `--dry-run` is the same code path as a real run minus one write.
 */

import path from 'path';

import buttonModule from './components/button';
import dialogModule from './components/dialog';
import { renderContract } from './contract';
import { componentExtension } from './detect';
import type { Framework, UiTarget } from './detect';
import { styleFilename, validateSpec } from './spec';
import type { ComponentModule } from './spec';
import { renderTests } from './test';

/** Every component this package can emit, keyed by its lowercase name. */
export const REGISTRY: Record<string, ComponentModule> = {
  button: buttonModule,
  dialog: dialogModule,
};

export interface EmittedFile {
  /** Project-relative path, with forward slashes. */
  path: string;
  contents: string;
  kind: 'component' | 'style' | 'contract' | 'test';
}

export interface EmitResult {
  files: EmittedFile[];
  /** Component names pulled in by `dependsOn`, in addition to those asked for. */
  pulledIn: string[];
  /** Semantic tokens every emitted component needs declared in the contract. */
  tokens: string[];
  /** Blocking problems. Non-empty means nothing should be written. */
  problems: string[];
}

/** Resolve requested names plus their dependencies, preserving order. */
export function resolve(names: string[]): { resolved: string[]; unknown: string[] } {
  const resolved: string[] = [];
  const unknown: string[] = [];
  const seen = new Set<string>();

  const visit = (raw: string): void => {
    const key = raw.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    const module = REGISTRY[key];
    if (!module) {
      unknown.push(raw);
      return;
    }
    // Dependencies first, so a Dialog's Button exists before the Dialog that
    // imports it, and the printed order matches the import order.
    for (const dep of module.spec.dependsOn) visit(dep);
    resolved.push(key);
  };

  for (const name of names) visit(name);
  return { resolved, unknown };
}

/** Which renderer a target needs, and whether we have it. */
export function rendererFor(
  module: ComponentModule,
  framework: Framework,
): ((target: UiTarget) => string) | null {
  if (framework === 'react' && module.react) return module.react;
  return null;
}

/**
 * Turn component names into files for this target.
 *
 * When no renderer exists for the detected framework, the component source is
 * omitted but the CSS, the contract and the behaviour test are still emitted.
 * That is a deliberate partial success: those three are framework-neutral and
 * are most of the value, and a developer writing the component by hand against
 * a real contract is in a far better position than one writing it against
 * prose.
 */
export function emit(names: string[], target: UiTarget): EmitResult {
  const { resolved, unknown } = resolve(names);
  const problems: string[] = unknown.map(
    (n) => `Unknown component "${n}". Run \`yuva ui list\` to see what is available.`,
  );

  const files: EmittedFile[] = [];
  const tokens = new Set<string>();
  const pulledIn = resolved.filter((r) => !names.map((n) => n.toLowerCase()).includes(r));

  for (const key of resolved) {
    const module = REGISTRY[key];
    const { spec } = module;

    // A spec that breaks the standard's own rules is a bug in this package, so
    // it fails loudly here rather than emitting something a gate will reject.
    const specProblems = validateSpec(spec);
    if (specProblems.length > 0) {
      problems.push(...specProblems);
      continue;
    }

    for (const token of spec.tokens) tokens.add(token);

    const dir = path.posix.join(target.componentDir.split(path.sep).join('/'), spec.name);
    const styleName = styleFilename(spec, target);
    const stylePath = path.posix.join(dir, styleName);
    const sourcePath = path.posix.join(dir, `${spec.name}${componentExtension(target)}`);
    const testPath = path.posix.join(dir, `${spec.name}.e2e.ts`);

    const render = rendererFor(module, target.framework);
    if (render) {
      files.push({ path: sourcePath, contents: render(target), kind: 'component' });
    }

    files.push({ path: stylePath, contents: renderStyles(spec.css, spec.name, target), kind: 'style' });

    // The behaviour suite comes from the same spec, not from a per-component
    // template, so a new component gets its keyboard and focus tests for free
    // and they cannot describe a contract the component does not have.
    //
    // Skipped entirely when `e2e` is not available: the file imports from it,
    // and an unresolvable import makes every fixture parameter an implicit any,
    // failing the user's typecheck. Adding a button must not break a build.
    const tests = target.e2eAvailable ? renderTests(spec) : '';
    if (tests) files.push({ path: testPath, contents: tests, kind: 'test' });

    files.push({
      path: path.posix.join('docs', 'components', `${spec.name}.md`),
      contents: renderContract(spec, {
        sourcePath: render ? sourcePath : '(not generated — no renderer for this framework)',
        stylePath,
        testPath: tests ? testPath : undefined,
        framework: render ? target.framework : `${target.framework} (source not generated)`,
      }),
      kind: 'contract',
    });
  }

  return { files, pulledIn, tokens: [...tokens].sort(), problems };
}

/**
 * Prefix a component's CSS with a header, and nothing else.
 *
 * The same CSS text serves plain stylesheets and CSS Modules: class selectors
 * are already local-safe names, and a Modules build hashes them on its own. No
 * rewriting means no chance of the stylesheet and the class references in the
 * component disagreeing.
 */
function renderStyles(css: string, name: string, target: UiTarget): string {
  const note =
    target.styling === 'css-modules'
      ? 'Imported as a CSS Module, so these class names are hashed at build time.\n   The component looks them up; never hard-code one elsewhere.'
      : 'A plain stylesheet, so these class names are global. They are prefixed\n   with the component name to keep that safe.';

  return `/* ${name} — generated by \`yuva ui add ${name.toLowerCase()}\`.
   Contract: docs/components/${name}.md

   ${note}

   Every value here is a token reference. A colour literal in this file is a
   blocking finding from the \`design-contract\` gate, and for good reason: it is
   how a codebase ends up with nine greys and no way to retheme.

   Tokens come from the file \`docs/design-contract.json\` declares. Compile them
   with \`yuva design init\`; never hand-write a value. */

${css}`;
}

/** One-line summaries for `yuva ui list`. */
export function catalogue(): Array<{ name: string; tier: number; purpose: string; frameworks: string }> {
  return Object.values(REGISTRY).map((m) => ({
    name: m.spec.name,
    tier: m.spec.tier,
    purpose: m.spec.purpose,
    frameworks: [m.react ? 'react' : null].filter(Boolean).join(', ') || 'none yet',
  }));
}
