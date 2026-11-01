import fs from 'fs';
import os from 'os';
import path from 'path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { compile } from '../lib/design-compiler';
import { componentExtension, detectTarget, SUPPORTED_FRAMEWORKS } from '../lib/ui/detect';
import type { UiTarget } from '../lib/ui/detect';
import { catalogue, emit, REGISTRY, resolve } from '../lib/ui/registry';
import { classHelper, validateSpec } from '../lib/ui/spec';
import { generateTests, renderTests } from '../lib/ui/test';

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuva-ui-'));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const write = (rel: string, contents: unknown): void => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof contents === 'string' ? contents : JSON.stringify(contents, null, 2));
};

const pkg = (deps: Record<string, string>, devDeps: Record<string, string> = {}): void =>
  write('package.json', { name: 'fixture', dependencies: deps, devDependencies: devDeps });

/** A target with everything explicit, for emitter tests that do not test detection. */
const target = (overrides: Partial<UiTarget> = {}): UiTarget => ({
  framework: 'react',
  frameworkDetected: true,
  styling: 'plain-css',
  stylingDetected: true,
  meta: 'vite',
  typescript: true,
  e2eAvailable: true,
  componentDir: 'src/components',
  componentDirExisted: true,
  evidence: [],
  ...overrides,
});

describe('detectTarget', () => {
  it('reads the framework from dependencies', () => {
    pkg({ react: '18.3.1' });
    expect(detectTarget(dir).framework).toBe('react');
    expect(detectTarget(dir).frameworkDetected).toBe(true);
  });

  it('reports html with no framework rather than guessing react', () => {
    pkg({});
    const t = detectTarget(dir);
    expect(t.framework).toBe('html');
    expect(t.frameworkDetected).toBe(false);
  });

  it.each([
    ['^4.0.0', 'tailwind4'],
    ['^4.0.0-beta.8', 'tailwind4'],
    ['4.1.2', 'tailwind4'],
    ['^3.4.0', 'tailwind3'],
    ['~3.0.0', 'tailwind3'],
  ])('tells Tailwind %s apart as %s', (range, expected) => {
    // The major version is the whole decision: v4 moved theming from a JS
    // config to a CSS @theme block, so a v3 config in a v4 project is ignored
    // silently and the component falls back to default utilities.
    pkg({ react: '18.0.0' }, { tailwindcss: range });
    expect(detectTarget(dir).styling).toBe(expected);
  });

  it('finds CSS Modules from a real file rather than from a dependency', () => {
    pkg({ react: '18.0.0' });
    write('src/components/Thing.module.css', '.thing { color: red; }');
    const t = detectTarget(dir);
    expect(t.styling).toBe('css-modules');
    expect(t.stylingDetected).toBe(true);
  });

  it('assumes CSS Modules for Next and says it was an assumption', () => {
    pkg({ next: '15.0.0', react: '18.0.0' });
    const t = detectTarget(dir);
    expect(t.styling).toBe('css-modules');
    expect(t.stylingDetected).toBe(false);
  });

  it('joins an existing component directory instead of making a second one', () => {
    pkg({ react: '18.0.0' });
    fs.mkdirSync(path.join(dir, 'app', 'components'), { recursive: true });
    const t = detectTarget(dir);
    expect(t.componentDir).toBe('app/components');
    expect(t.componentDirExisted).toBe(true);
  });

  it('uses the SvelteKit convention when there is no existing directory', () => {
    pkg({ svelte: '5.0.0', '@sveltejs/kit': '2.0.0' });
    const t = detectTarget(dir);
    expect(t.framework).toBe('svelte');
    expect(t.componentDir).toBe('src/lib/components');
  });

  it('detects e2e from either the manifest or node_modules', () => {
    pkg({ react: '18.0.0' });
    expect(detectTarget(dir).e2eAvailable).toBe(false);

    pkg({ react: '18.0.0' }, { e2e: '^0.15.1' });
    expect(detectTarget(dir).e2eAvailable).toBe(true);

    pkg({ react: '18.0.0' });
    fs.mkdirSync(path.join(dir, 'node_modules', 'e2e'), { recursive: true });
    expect(detectTarget(dir).e2eAvailable).toBe(true);
  });

  it('survives an unreadable package.json instead of throwing', () => {
    write('package.json', '{ not json');
    expect(() => detectTarget(dir)).not.toThrow();
    expect(detectTarget(dir).framework).toBe('html');
  });

  it('explains every decision it made', () => {
    pkg({ next: '15.0.0', react: '18.0.0' }, { typescript: '5.0.0' });
    const t = detectTarget(dir);
    // One evidence line per decision, so `ui detect` can show its working.
    for (const topic of ['framework', 'build', 'styling', 'typescript', 'components', 'e2e']) {
      expect(t.evidence.some((e) => e.startsWith(topic)), topic).toBe(true);
    }
  });

  it('picks the file extension from the framework and language', () => {
    expect(componentExtension(target({ framework: 'react', typescript: true }))).toBe('.tsx');
    expect(componentExtension(target({ framework: 'react', typescript: false }))).toBe('.jsx');
    expect(componentExtension(target({ framework: 'vue' }))).toBe('.vue');
    expect(componentExtension(target({ framework: 'svelte' }))).toBe('.svelte');
  });
});

describe('every registered spec obeys the standard', () => {
  it.each(Object.keys(REGISTRY))('%s passes spec validation', (key) => {
    // A spec that breaks a rule is a bug in this package, not something a user
    // can trigger, so it must be impossible to ship one.
    expect(validateSpec(REGISTRY[key].spec)).toEqual([]);
  });

  it.each(Object.keys(REGISTRY))('%s css contains no colour literal', (key) => {
    const css = REGISTRY[key].spec.css.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\s*\(/);
  });

  it.each(Object.keys(REGISTRY))('%s css references no primitive token', (key) => {
    // A primitive hard-codes a ramp position, which is what tokens exist to
    // avoid. The design-contract gate also catches this on the emitted file.
    expect(REGISTRY[key].spec.css).not.toMatch(/var\(--n-\d+\)/);
  });

  it.each(Object.keys(REGISTRY))('%s names at least three expected misuses', (key) => {
    expect(REGISTRY[key].spec.doNot.length).toBeGreaterThanOrEqual(3);
  });

  it.each(Object.keys(REGISTRY))('%s states its keyboard contract explicitly', (key) => {
    expect(REGISTRY[key].spec.keyboard.length).toBeGreaterThan(0);
  });

  it('catches a spec that breaks a rule', () => {
    // Guards the validator itself: a validator that never fires is decoration.
    const broken = {
      ...REGISTRY.button.spec,
      css: '.x { color: #ff0000; background: var(--n-500); }',
      doNot: ['only one'],
      keyboard: [],
      variants: [
        { axis: 'a', values: ['1'], note: '' },
        { axis: 'b', values: ['1'], note: '' },
        { axis: 'c', values: ['1'], note: '' },
        { axis: 'd', values: ['1'], note: '' },
      ],
    };
    const problems = validateSpec(broken).join(' ');
    expect(problems).toMatch(/colour literal/);
    expect(problems).toMatch(/primitive token/);
    expect(problems).toMatch(/three named misuses/);
    expect(problems).toMatch(/C7 is empty/);
    expect(problems).toMatch(/variant axes/);
  });

  it('requires an overlay to restore focus', () => {
    const overlayWithoutRestore = {
      ...REGISTRY.dialog.spec,
      behaviours: REGISTRY.dialog.spec.behaviours.filter((b) => b !== 'focus-restore'),
    };
    expect(validateSpec(overlayWithoutRestore).join(' ')).toMatch(/restore focus/);
  });
});

describe('the design compiler and the component factory agree on tokens', () => {
  it('declares every token every component uses', () => {
    // The test that ties the two halves together. If a component references a
    // token the compiler does not emit, CSS fails SILENTLY -- the control
    // renders with no colour rather than erroring -- so nothing would catch it
    // at runtime either.
    const declared = new Set(compile().semanticTokens);
    for (const [key, module] of Object.entries(REGISTRY)) {
      for (const token of module.spec.tokens) {
        expect(declared.has(token), `${key} uses ${token}, which no compiled token file declares`).toBe(true);
      }
    }
  });

  it('declares every token the emitted CSS actually references', () => {
    // spec.tokens is a claim; this reads the CSS. They can disagree.
    const declared = new Set(compile().semanticTokens);
    for (const [key, module] of Object.entries(REGISTRY)) {
      const used = [...module.spec.css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]);
      for (const token of new Set(used)) {
        expect(declared.has(token), `${key} CSS references ${token}`).toBe(true);
      }
    }
  });
});

describe('resolve', () => {
  it('pulls in dependencies, before the component that needs them', () => {
    const { resolved } = resolve(['dialog']);
    expect(resolved).toContain('button');
    expect(resolved.indexOf('button')).toBeLessThan(resolved.indexOf('dialog'));
  });

  it('does not emit a component twice when it is asked for and depended on', () => {
    const { resolved } = resolve(['button', 'dialog', 'button']);
    expect(resolved.filter((r) => r === 'button')).toHaveLength(1);
  });

  it('reports unknown names instead of silently skipping them', () => {
    const { resolved, unknown } = resolve(['button', 'carousel']);
    expect(resolved).toEqual(['button']);
    expect(unknown).toEqual(['carousel']);
  });

  it('is case-insensitive, because a user types Button', () => {
    expect(resolve(['Button']).resolved).toEqual(['button']);
  });
});

describe('emit', () => {
  it('writes four kinds of file per component', () => {
    const result = emit(['button'], target());
    expect(result.files.map((f) => f.kind).sort()).toEqual(['component', 'contract', 'style', 'test']);
  });

  it('puts the contract in docs/components, where the gate looks for it', () => {
    const result = emit(['button'], target());
    const contract = result.files.find((f) => f.kind === 'contract');
    expect(contract?.path).toBe('docs/components/Button.md');
  });

  it('names the stylesheet for the styling strategy', () => {
    expect(emit(['button'], target({ styling: 'plain-css' })).files.find((f) => f.kind === 'style')?.path)
      .toBe('src/components/Button/Button.css');
    expect(emit(['button'], target({ styling: 'css-modules' })).files.find((f) => f.kind === 'style')?.path)
      .toBe('src/components/Button/Button.module.css');
  });

  it('skips the behaviour test when e2e is unavailable', () => {
    // Emitting it would break the user's typecheck: the import does not
    // resolve, so every fixture parameter becomes an implicit any.
    const result = emit(['button'], target({ e2eAvailable: false }));
    expect(result.files.some((f) => f.kind === 'test')).toBe(false);
    // Everything else still ships.
    expect(result.files.some((f) => f.kind === 'component')).toBe(true);
    expect(result.files.some((f) => f.kind === 'contract')).toBe(true);
  });

  it('still emits the contract and styles with no renderer for the framework', () => {
    const result = emit(['button'], target({ framework: 'svelte' }));
    expect(result.files.some((f) => f.kind === 'component')).toBe(false);
    expect(result.files.some((f) => f.kind === 'style')).toBe(true);
    expect(result.files.some((f) => f.kind === 'contract')).toBe(true);
    const contract = result.files.find((f) => f.kind === 'contract')?.contents ?? '';
    // And says so, rather than pointing at a file that was never written.
    expect(contract).toContain('not generated');
  });

  it('reports which components it pulled in on its own', () => {
    const result = emit(['dialog'], target());
    expect(result.pulledIn).toEqual(['button']);
  });

  it('refuses an unknown name and emits nothing for it', () => {
    const result = emit(['carousel'], target());
    expect(result.problems.join(' ')).toMatch(/Unknown component/);
    expect(result.files).toHaveLength(0);
  });

  it('collects the union of tokens across everything it emitted', () => {
    const result = emit(['dialog'], target());
    expect(result.tokens).toContain('--scrim');
    expect(result.tokens).toContain('--accent');
    expect(result.tokens).toEqual([...result.tokens].sort());
  });

  it('uses posix separators so the paths print the same on every platform', () => {
    for (const file of emit(['dialog'], target()).files) {
      expect(file.path).not.toContain('\\');
    }
  });
});

describe('the emitted React source', () => {
  // Matched by path, not by position: emitting `dialog` resolves Button first
  // because Dialog depends on it, so "the first component file" is Button's.
  const source = (overrides: Partial<UiTarget> = {}, name = 'button'): string => {
    const wanted = name.charAt(0).toUpperCase() + name.slice(1);
    const file = emit([name], target(overrides)).files.find(
      (f) => f.kind === 'component' && f.path.includes(`/${wanted}/`),
    );
    expect(file, `no component file emitted for ${name}`).toBeDefined();
    return file?.contents ?? '';
  };

  it('imports the stylesheet the emitter wrote', () => {
    expect(source({ styling: 'plain-css' })).toContain("import './Button.css'");
    expect(source({ styling: 'css-modules' })).toContain("import styles from './Button.module.css'");
  });

  it('looks class names up under CSS Modules and uses literals otherwise', () => {
    expect(source({ styling: 'css-modules' })).toContain('styles[n] ?? n');
    expect(source({ styling: 'plain-css' })).not.toContain('styles[n]');
  });

  it('types its props under TypeScript and omits the types otherwise', () => {
    expect(source({ typescript: true })).toContain('export interface ButtonProps');
    expect(source({ typescript: false })).not.toContain('export interface ButtonProps');
    expect(source({ typescript: false })).not.toContain(': ButtonProps');
  });

  it('blocks a second activation two ways, not one', () => {
    // `disabled` alone loses a handler already queued; a guard alone leaves the
    // control in the tab order. The contract requires both.
    const css = source();
    expect(css).toContain('const inert = disabled || pending;');
    expect(css).toContain('disabled={inert}');
    expect(css).toMatch(/if \(inert\) \{[\s\S]*?return;/);
  });

  it('announces the pending state rather than only drawing it', () => {
    expect(source()).toContain('aria-busy');
    expect(source()).toContain('aria-hidden="true"');
  });

  it('captures the focus-restore target when the dialog opens, not when it closes', () => {
    // By close time the trigger may have unmounted and activeElement is the
    // dialog itself, so reading it late restores focus to nothing.
    const dialog = source({}, 'dialog');
    expect(dialog).toContain('returnFocusTo.current = document.activeElement');
    expect(dialog).toMatch(/if \(target && document\.contains\(target\)\) target\.focus\(\)/);
  });

  it('guards showModal against being called on an open dialog', () => {
    // It throws, and React's double-invoked development effects make it easy.
    expect(source({}, 'dialog')).toContain('if (!node.open) node.showModal()');
  });

  it('restores the body overflow it changed, even on unmount', () => {
    const dialog = source({}, 'dialog');
    expect(dialog).toContain('const previousOverflow = document.body.style.overflow');
    expect(dialog).toContain('document.body.style.overflow = previousOverflow');
  });

  it('names the dialog with a generated id so two cannot collide', () => {
    const dialog = source({}, 'dialog');
    expect(dialog).toContain('useId()');
    expect(dialog).toContain('aria-labelledby={titleId}');
  });

  it('gives the icon-only close button an accessible name', () => {
    expect(source({}, 'dialog')).toContain('aria-label="Close dialog"');
  });

  it('prevents the native cancel so the open prop never lies', () => {
    expect(source({}, 'dialog')).toContain('event.preventDefault()');
  });

  it('points at its contract, so the next reader finds the rules', () => {
    expect(source()).toContain('docs/components/Button.md');
  });
});

describe('the emitted contract', () => {
  const contract = (name = 'button'): string => {
    const wanted = name.charAt(0).toUpperCase() + name.slice(1);
    return (
      emit([name], target()).files.find(
        (f) => f.kind === 'contract' && f.path.endsWith(`${wanted}.md`),
      )?.contents ?? ''
    );
  };

  it('has all twelve sections, in order', () => {
    const text = contract();
    let last = -1;
    for (let i = 1; i <= 12; i += 1) {
      const at = text.indexOf(`## C${i}.`);
      expect(at, `C${i} missing`).toBeGreaterThan(-1);
      expect(at, `C${i} out of order`).toBeGreaterThan(last);
      last = at;
    }
  });

  it('cross-references the files that were actually written', () => {
    const text = contract();
    expect(text).toContain('src/components/Button/Button.tsx');
    expect(text).toContain('src/components/Button/Button.css');
  });

  it('lists the tokens and says primitives are not allowed', () => {
    const text = contract();
    expect(text).toContain('--accent');
    expect(text).toContain('--n-500');
    expect(text).toMatch(/never a primitive/);
  });

  it('says plainly that a visual pass is not evidence the component works', () => {
    expect(contract()).toMatch(/no screenshot can settle/i);
  });

  it('escapes pipes so a note cannot break a markdown table', () => {
    const text = contract('dialog');
    // The onClose note contains "escape" | "backdrop" | "close-button".
    expect(text).toContain('\\|');
  });
});

describe('the generated behaviour tests', () => {
  it('derives tests from the behaviours a spec declares', () => {
    const buttonTests = generateTests(REGISTRY.button.spec).map((t) => t.name).join(' ');
    expect(buttonTests).toMatch(/cannot fire its action twice/);
    expect(buttonTests).toMatch(/disabled/);
    expect(buttonTests).not.toMatch(/focus inside/);

    const dialogTests = generateTests(REGISTRY.dialog.spec).map((t) => t.name).join(' ');
    expect(dialogTests).toMatch(/returns focus/);
    expect(dialogTests).toMatch(/keeps focus inside/);
    expect(dialogTests).toMatch(/Escape/);
  });

  it('uses the real e2e API, not an invented one', () => {
    const text = renderTests(REGISTRY.dialog.spec);
    expect(text).toContain("import { test } from 'e2e'");
    expect(text).toMatch(/async \(\{ app, agent \}\) =>/);
    expect(text).toContain("await app.open('/')");
    expect(text).toContain('await agent.act(');
    expect(text).toContain('await agent.assert(');
  });

  it('does not ask the agent to press the same key twice', () => {
    // The Dialog contract lists Escape twice, under different conditions.
    const text = renderTests(REGISTRY.dialog.spec);
    expect(text).not.toMatch(/Escape, Escape/);
  });

  it('labels each test with its contract section exactly once', () => {
    const text = renderTests(REGISTRY.dialog.spec);
    expect(text).not.toMatch(/C\d\. C\d\./);
    expect(text).toMatch(/\/\/ C7\./);
  });

  it('wraps long strings without gluing words together', () => {
    const text = renderTests(REGISTRY.dialog.spec);
    // A concatenated literal must keep its inter-line space inside the quotes.
    for (const m of text.matchAll(/'([^']*)'\n\s+\+ '/g)) {
      expect(m[1].endsWith(' '), `"${m[1].slice(-24)}" loses its space`).toBe(true);
    }
  });

  it('says how many model calls it will cost', () => {
    expect(renderTests(REGISTRY.dialog.spec)).toMatch(/COST:/);
  });

  it('stays economical: no component generates more than eight tests', () => {
    // Each agent.act is a model call when the app changes. A suite nobody can
    // afford to run is a suite nobody runs.
    for (const [key, module] of Object.entries(REGISTRY)) {
      expect(generateTests(module.spec).length, key).toBeLessThanOrEqual(8);
      expect(generateTests(module.spec).length, key).toBeGreaterThan(0);
    }
  });
});

describe('classHelper', () => {
  it('types its parameters under TypeScript', () => {
    expect(classHelper(target({ typescript: true }))).toContain('Array<string | false | null | undefined>');
    expect(classHelper(target({ typescript: false }))).not.toContain('Array<string');
  });

  it('filters falsy names, so a conditional class is safe to pass', () => {
    expect(classHelper(target())).toContain('filter(Boolean)');
  });
});

describe('catalogue', () => {
  it('reports which frameworks each component can render for', () => {
    for (const entry of catalogue()) {
      expect(entry.frameworks).toBe(SUPPORTED_FRAMEWORKS.join(', '));
    }
  });

  it('lists every registered component', () => {
    expect(catalogue()).toHaveLength(Object.keys(REGISTRY).length);
  });
});
