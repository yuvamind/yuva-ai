/**
 * The component model: one declarative spec per component, many renderers.
 *
 * Why this shape. `yuva ui` detects the project's framework at runtime, which
 * invites an N-frameworks x M-components explosion of templates. The way out is
 * to notice that most of a component's VOLUME is framework-neutral:
 *
 *   shared   anatomy, props, variants, states, keyboard map, ARIA contract,
 *            composition rules, misuse list, the CSS, the token list, the
 *            twelve-section contract document, the behaviour test plan
 *   per fw   the source template, and only that
 *
 * So a spec carries everything in the first column and each renderer supplies
 * the second. Adding Vue means writing templates, not re-deriving contracts;
 * adding a component means writing one spec plus one template per framework
 * that already exists.
 *
 * The templates are hand-written per framework rather than generated from an
 * abstract tree. That is deliberate: a Dialog's focus trap and focus
 * restoration are real logic with real edge cases, and code synthesised from a
 * generic description of "overlay" would be plausible rather than correct. The
 * spec says WHICH behaviours apply; the template implements them properly.
 */

import type { UiTarget } from './detect';

/** Tier 0 primitives take no data. Tier 1 compose them. Tier 2 may fetch. */
export type Tier = 0 | 1 | 2;

/** C2: a named part. The name binds the class, the slot and the test selector. */
export interface Part {
  /** Lowercase, hyphenated. Becomes the CSS class and the test hook. */
  part: string;
  /** The element or component it renders as. */
  element: string;
  note: string;
}

/** C3: one entry in the public API table. */
export interface Prop {
  name: string;
  type: string;
  default: string;
  required: boolean;
  note: string;
}

/** C4: one closed variant axis. Three axes maximum, per the standard. */
export interface VariantAxis {
  axis: string;
  values: string[];
  note: string;
}

/** C5: a state, and what changes both visually and behaviourally. */
export interface StateSpec {
  state: string;
  visual: string;
  behaviour: string;
}

/** C7: one row of the keyboard contract. */
export interface KeyBinding {
  keys: string;
  when: string;
  does: string;
}

/** C8: the accessibility contract. */
export interface A11ySpec {
  role: string;
  nameFrom: string;
  aria: string[];
  focus: string;
  announces: string;
}

/** C11: what may nest where. */
export interface Composition {
  mayContain: string[];
  mayBeContainedBy: string[];
  neverInside: string[];
}

/**
 * Behaviours a renderer must wire up. A closed set, because each one is
 * hand-implemented per framework and an open set would mean the spec could
 * request something no renderer knows how to build.
 */
export type Behaviour =
  | 'activate'
  | 'disabled'
  | 'pending'
  | 'overlay'
  | 'dismiss-escape'
  | 'dismiss-outside'
  | 'focus-trap'
  | 'focus-restore'
  | 'scroll-lock'
  | 'five-states'
  | 'preserve-scroll'
  | 'roving-tabindex'
  | 'labelled'
  | 'validation'
  | 'sortable';

export interface ComponentSpec {
  name: string;
  tier: Tier;
  /** C1, one sentence: the job no existing component does. */
  purpose: string;
  anatomy: Part[];
  props: Prop[];
  variants: VariantAxis[];
  states: StateSpec[];
  /** C6 */
  interaction: string[];
  keyboard: KeyBinding[];
  a11y: A11ySpec;
  /** C9 */
  responsive: string[];
  /** C10 */
  content: string[];
  composition: Composition;
  /** C12: expected misuses, named so a reviewer links instead of re-arguing. */
  doNot: string[];
  behaviours: Behaviour[];
  /** Semantic tokens this component references. Checked against the contract. */
  tokens: string[];
  /** Other generated components it needs. Emitted alongside. */
  dependsOn: string[];
  /**
   * The component's CSS, token-only, with class names matching `anatomy`.
   * Written against bare class selectors; the emitter rewrites them for CSS
   * Modules, so the same text serves both strategies.
   */
  css: string;
}

/** A spec plus the templates that can render it. */
export interface ComponentModule {
  spec: ComponentSpec;
  /** Returns the component source for a React target. */
  react?: (target: UiTarget) => string;
  /** Returns a behaviour test, in the repo's `e2e` style. */
  test?: (target: UiTarget) => string;
}

/**
 * The class-name helper a template calls as `cls('btn', cond && 'is-open')`.
 *
 * With CSS Modules the generated class is a hashed local identifier, so a name
 * has to be looked up; with a plain stylesheet it is the literal. Emitting the
 * helper rather than resolving names at generation time is what lets ONE
 * template serve both strategies AND handle names computed at runtime, such as
 * `btn--${variant}`, which a generation-time lookup cannot see.
 */
export function classHelper(target: UiTarget): string {
  if (target.styling === 'css-modules') {
    return [
      '// CSS Modules hash the class names, so look each one up. The fallback to',
      '// the raw name lets a global utility class through unchanged.',
      target.typescript
        ? 'const cls = (...names: Array<string | false | null | undefined>): string =>'
        : 'const cls = (...names) =>',
      "  names.filter(Boolean).map((n) => styles[n] ?? n).join(' ');",
    ].join('\n');
  }
  return [
    target.typescript
      ? 'const cls = (...names: Array<string | false | null | undefined>): string =>'
      : 'const cls = (...names) =>',
    "  names.filter(Boolean).join(' ');",
  ].join('\n');
}

/** The import line a component needs for its styles, if any. */
export function styleImport(spec: ComponentSpec, target: UiTarget): string {
  if (target.styling === 'css-modules') {
    return `import styles from './${spec.name}.module.css';`;
  }
  return `import './${spec.name}.css';`;
}

/** The stylesheet filename for this target. */
export function styleFilename(spec: ComponentSpec, target: UiTarget): string {
  return target.styling === 'css-modules'
    ? `${spec.name}.module.css`
    : `${spec.name}.css`;
}

/**
 * Validate a spec against the standard's own rules, at build time.
 *
 * These are the rules a human reviewer would otherwise have to remember on
 * every new component, so they are checked once here and tested in CI. A spec
 * that breaks one is a bug in this package, never something a user can trigger.
 */
export function validateSpec(spec: ComponentSpec): string[] {
  const problems: string[] = [];

  if (spec.variants.length > 3) {
    problems.push(
      `${spec.name}: ${spec.variants.length} variant axes. The standard caps it at ` +
        `three -- a fourth axis means this is two components.`,
    );
  }

  if (spec.anatomy.length === 0) problems.push(`${spec.name}: no anatomy parts named.`);
  if (spec.doNot.length < 3) {
    problems.push(`${spec.name}: C12 needs at least three named misuses, has ${spec.doNot.length}.`);
  }
  if (spec.keyboard.length === 0) {
    problems.push(
      `${spec.name}: C7 is empty. A component that handles no keys must say so ` +
        `explicitly, so reviewers can tell "none" from "nobody thought about it".`,
    );
  }

  // Tier 0 and 1 must not fetch. The design-contract lint enforces this on the
  // emitted file too; catching it here means it can never be emitted at all.
  if (spec.tier < 2 && /\bfetch\(|useQuery|useSWR|axios/.test(spec.css)) {
    problems.push(`${spec.name}: tier ${spec.tier} component appears to fetch data.`);
  }

  // The CSS must reference only tokens. This is the rule that keeps generated
  // components from reintroducing the literals the whole system exists to ban.
  const literals = findColourLiterals(spec.css);
  if (literals.length > 0) {
    problems.push(
      `${spec.name}: colour literal(s) in CSS: ${literals.join(', ')}. ` +
        `Only tokens.css may contain literals.`,
    );
  }

  // A primitive token hard-codes a ramp position and defeats the point.
  const primitives = [...spec.css.matchAll(/var\((--n-\d+)\)/g)].map((m) => m[1]);
  if (primitives.length > 0) {
    problems.push(
      `${spec.name}: references primitive token(s) ${[...new Set(primitives)].join(', ')}. ` +
        `Use a semantic token instead.`,
    );
  }

  // Every token the CSS uses must be declared, or the review of this spec is
  // reviewing a different set of tokens than the one that ships.
  const used = new Set([...spec.css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]));
  for (const token of used) {
    if (!spec.tokens.includes(token) && !token.startsWith(`--${spec.name.toLowerCase()}-`)) {
      problems.push(`${spec.name}: uses ${token} but does not declare it in spec.tokens.`);
    }
  }

  if (spec.behaviours.includes('five-states')) {
    for (const required of ['loading', 'empty', 'error', 'partial', 'populated']) {
      if (!spec.states.some((s) => s.state === required)) {
        problems.push(`${spec.name}: declares five-states but has no "${required}" state.`);
      }
    }
  }

  if (spec.behaviours.includes('overlay') && !spec.behaviours.includes('focus-restore')) {
    problems.push(
      `${spec.name}: an overlay that does not restore focus leaves the keyboard ` +
        `user at the top of the document when it closes.`,
    );
  }

  return problems;
}

/** Colour literals, ignoring comments. Mirrors the design-contract lint. */
function findColourLiterals(css: string): string[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Set<string>();
  for (const m of withoutComments.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) found.add(m[0]);
  for (const m of withoutComments.matchAll(
    /\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\s*\(/g,
  )) {
    found.add(m[0].trim());
  }
  return [...found];
}
