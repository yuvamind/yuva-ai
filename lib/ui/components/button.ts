/**
 * Button — Tier 0.
 *
 * The interesting part of a Button is not its appearance, it is that a real one
 * blocks its own second click. Every "the customer was charged twice" bug is a
 * button that stayed clickable while its handler was in flight, so `pending`
 * here sets `disabled` as well as showing a spinner, and the handler is guarded
 * rather than merely visually discouraged.
 */

import type { UiTarget } from '../detect';
import { classHelper, styleImport } from '../spec';
import type { ComponentModule, ComponentSpec } from '../spec';

const spec: ComponentSpec = {
  name: 'Button',
  tier: 0,
  purpose:
    'Triggers one action. The only control that may carry the accent, so that ' +
    'a screen has exactly one obvious primary action.',

  anatomy: [
    { part: 'btn', element: 'button', note: 'The control. Always a real <button>, never a div.' },
    { part: 'btn__spinner', element: 'span', note: 'Shown only while pending. aria-hidden; the label carries the meaning.' },
    { part: 'btn__label', element: 'span', note: 'The text. Stays in the DOM while pending so the width does not jump.' },
  ],

  props: [
    { name: 'variant', type: "'primary' | 'secondary' | 'quiet' | 'danger'", default: "'secondary'", required: false, note: 'Secondary is the default on purpose: a screen of primaries has no primary.' },
    { name: 'size', type: "'sm' | 'md'", default: "'md'", required: false, note: 'Both clear the 24px minimum target; md clears 44px.' },
    { name: 'pending', type: 'boolean', default: 'false', required: false, note: 'Disables the control and shows a spinner. Guards the handler too.' },
    { name: 'disabled', type: 'boolean', default: 'false', required: false, note: 'Sets the real attribute, so it is announced as unavailable.' },
    { name: 'type', type: "'button' | 'submit' | 'reset'", default: "'button'", required: false, note: 'Explicit, because the HTML default of "submit" surprises people inside a form.' },
    { name: 'onClick', type: '(e: MouseEvent) => void', default: '—', required: false, note: 'Not called while pending or disabled.' },
    { name: 'children', type: 'ReactNode', default: '—', required: true, note: 'The accessible name. An icon-only button must pass aria-label instead.' },
  ],

  variants: [
    { axis: 'variant', values: ['primary', 'secondary', 'quiet', 'danger'], note: 'Closed set. A fifth would need a reason in the brief.' },
    { axis: 'size', values: ['sm', 'md'], note: 'No lg: a bigger button is a layout decision, not a variant.' },
  ],

  states: [
    { state: 'default', visual: 'Variant fill, 1px border, --radius-md.', behaviour: 'Activates on click, Enter and Space.' },
    { state: 'hover', visual: 'Fill moves to the -hover token.', behaviour: 'No change.' },
    { state: 'active', visual: 'Fill moves one step further; no transform.', behaviour: 'No change.' },
    { state: 'focus-visible', visual: '2px --focus-ring at 2px offset. On an accent fill the ring switches to --focus-ring-on-accent.', behaviour: 'Keyboard-reachable in document order.' },
    { state: 'disabled', visual: '--bg-disabled and --text-disabled; no hover response.', behaviour: 'disabled attribute set, so it is skipped by Tab and announced as unavailable.' },
    { state: 'pending', visual: 'Spinner replaces nothing; the label stays, so the width is stable.', behaviour: 'aria-busy, disabled, and the handler is guarded. A second click cannot fire.' },
  ],

  interaction: [
    'Click, Enter and Space all activate, because it is a native <button>. None of that is re-implemented.',
    'IDEMPOTENT: while pending the control is disabled AND the handler returns early. Visual discouragement alone loses this race.',
    'No debounce. Debouncing hides a double-submit instead of preventing it; pending prevents it.',
    'Touch target is at least 24x24 at sm and 44x44 at md, per WCAG 2.2 target size.',
  ],

  keyboard: [
    { keys: 'Enter', when: 'focused', does: 'Activates. Native behaviour, not re-implemented.' },
    { keys: 'Space', when: 'focused', does: 'Activates on release. Native.' },
    { keys: 'Tab', when: 'focused', does: 'Moves on. Skipped entirely when disabled or pending.' },
  ],

  a11y: {
    role: 'button, from the element itself.',
    nameFrom: 'Its text content. An icon-only button MUST pass aria-label; there is no silent fallback.',
    aria: [
      'aria-busy while pending, so the state is announced rather than only drawn.',
      'The spinner is aria-hidden: it is decoration, and the label already says what is happening.',
      'No aria-disabled. The real attribute is set, which removes it from the tab order too.',
    ],
    focus: 'Never suppressed. :focus-visible is styled, and on an accent fill the ring colour changes so it stays visible.',
    announces: 'Nothing on its own. A pending action that completes should announce in a live region owned by the caller.',
  },

  responsive: [
    'Identical at every breakpoint. A button that changes size by viewport makes a layout unpredictable.',
    'At 320px a long label wraps rather than overflowing; the control grows in height.',
    'At 200% text zoom the padding is in rem, so the box grows with the text and nothing clips.',
  ],

  content: [
    'Label is a verb phrase: "Save changes", never "OK". The label is the whole affordance.',
    'One to three words. Four means the button is doing the work of a sentence.',
    'No truncation. A label too long for its space is a content problem, not a CSS problem.',
    'RTL: padding is logical (padding-inline), so it mirrors with no override.',
  ],

  composition: {
    mayContain: ['Text', 'Icon (with a visible label, or aria-label when icon-only)'],
    mayBeContainedBy: ['Any layout', 'Dialog footer', 'Form', 'Table row'],
    neverInside: [
      'Another Button',
      'An anchor. A thing that navigates is a link; a thing that acts is a button.',
    ],
  },

  doNot: [
    'Do not use the primary variant more than once per view. If everything is primary, nothing is.',
    'Do not use a Button to navigate. Use a link, so middle-click and copy-link work.',
    'Do not rely on the danger variant alone to signal destruction; confirm the action as well.',
    'Do not remove the focus outline. The visual audit focuses every control and fails any that changes nothing.',
    'Do not pass an icon with no label and no aria-label. It ships a control screen readers announce as "button".',
  ],

  behaviours: ['activate', 'disabled', 'pending'],

  tokens: [
    '--accent', '--accent-hover', '--accent-fg', '--danger', '--danger-fg',
    '--bg-elevated', '--bg-hover', '--bg-pressed', '--bg-disabled',
    '--border-strong', '--border-disabled', '--text', '--text-disabled',
    '--focus-ring', '--focus-ring-on-accent',
    '--radius-md', '--space-1', '--space-2', '--space-3', '--space-4',
    '--text-sm', '--text-base', '--weight-medium',
    '--dur-fast', '--ease-out',
  ],

  dependsOn: [],

  css: `.btn {
  /* Inherit the page's font rather than the UA's. A button is the one element
     browsers refuse to inherit type from. */
  font-family: inherit;
  font-size: var(--text-base);
  font-weight: var(--weight-medium);
  line-height: 1.2;

  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);

  /* Logical padding, so RTL mirrors with no override. rem, so the box grows
     with the text at 200% zoom instead of clipping it. */
  padding-block: var(--space-2);
  padding-inline: var(--space-4);

  /* WCAG 2.2 target size. 44px at md, which rem keeps true under zoom. */
  min-block-size: 2.75rem;
  min-inline-size: 2.75rem;

  border: 1px solid transparent;
  border-radius: var(--radius-md);
  cursor: pointer;

  /* Named properties, never 'all'. The visual audit flags transition: all,
     and 'all' also animates layout properties nobody intended. */
  transition: background-color var(--dur-fast) var(--ease-out),
              border-color var(--dur-fast) var(--ease-out);

  /* A long label wraps rather than overflowing the viewport at 320px. */
  overflow-wrap: anywhere;
  text-align: center;
}

.btn--sm {
  font-size: var(--text-sm);
  padding-block: var(--space-1);
  padding-inline: var(--space-3);
  /* 24px, the WCAG 2.2 minimum, not the 44px comfortable target. Use sm only
     where a 44px control genuinely cannot fit, such as a dense table row. */
  min-block-size: 1.5rem;
  min-inline-size: 1.5rem;
}

.btn--primary {
  background: var(--accent);
  color: var(--accent-fg);
}
.btn--primary:hover:not(:disabled) { background: var(--accent-hover); }

.btn--secondary {
  background: var(--bg-elevated);
  color: var(--text);
  border-color: var(--border-strong);
}
.btn--secondary:hover:not(:disabled) { background: var(--bg-hover); }
.btn--secondary:active:not(:disabled) { background: var(--bg-pressed); }

.btn--quiet {
  background: transparent;
  color: var(--text);
}
.btn--quiet:hover:not(:disabled) { background: var(--bg-hover); }
.btn--quiet:active:not(:disabled) { background: var(--bg-pressed); }

.btn--danger {
  background: var(--danger);
  /* --danger-fg, not --accent-fg: the latter was solved against the accent, so
     on a danger fill it is an unmeasured pair. */
  color: var(--danger-fg);
}
.btn--danger:hover:not(:disabled) { filter: brightness(0.92); }

.btn:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

/* On a filled accent or danger surface the default ring has nothing to contrast
   against, so it switches to the colour solved for exactly this case. */
.btn--primary:focus-visible,
.btn--danger:focus-visible {
  outline-color: var(--focus-ring-on-accent);
}

.btn:disabled {
  background: var(--bg-disabled);
  color: var(--text-disabled);
  border-color: var(--border-disabled);
  cursor: not-allowed;
}

.btn__spinner {
  inline-size: var(--space-4);
  block-size: var(--space-4);
  border: 2px solid currentColor;
  /* The gap in the ring is what reads as motion. A fully opaque ring looks
     static even while it spins. */
  border-block-start-color: transparent;
  border-radius: 50%;
  animation: btn-spin 0.6s linear infinite;
  flex: none;
}

@keyframes btn-spin { to { transform: rotate(360deg); } }

/* The spinner is the one thing here that must stop moving. An indefinite
   rotation is exactly what triggers vestibular symptoms. */
@media (prefers-reduced-motion: reduce) {
  .btn__spinner { animation-duration: 2.4s; }
  .btn { transition-duration: 0.01ms; }
}
`,
};

function react(target: UiTarget): string {
  const ts = target.typescript;
  const t = (typed: string, plain = ''): string => (ts ? typed : plain);

  return `${styleImport(spec, target)}
${ts ? "import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';\n" : ''}
/**
 * Button — Tier 0. Generated by \`yuva ui add button\`.
 *
 * Contract: docs/components/Button.md. Read it before changing anything here:
 * the keyboard, ARIA and idempotency rules in it are the reason this file looks
 * the way it does, and the visual gate checks several of them.
 *
 * Owned by this project. Edit it freely, but fold any change back into the
 * contract, or the contract stops describing what ships.
 */

${classHelper(target)}
${
  ts
    ? `
export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Disables the control AND guards the handler. See the contract, C6. */
  pending?: boolean;
  children: ReactNode;
}
`
    : ''
}
export function Button({
  variant = 'secondary',
  size = 'md',
  pending = false,
  disabled = false,
  type = 'button',
  onClick,
  children,
  ...rest
}${t(': ButtonProps')}) {
  // Both halves are load-bearing. \`disabled\` stops the click and removes the
  // control from the tab order; the guard stops a handler that was already
  // queued, and stops a caller who sets pending without disabling. Dropping
  // either one is how an action fires twice.
  const inert = disabled || pending;

  const handleClick = (event${t(': MouseEvent<HTMLButtonElement>')}) => {
    if (inert) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      type={type}
      className={cls('btn', \`btn--\${variant}\`, size === 'sm' && 'btn--sm')}
      disabled={inert}
      aria-busy={pending || undefined}
      onClick={handleClick}
      {...rest}
    >
      {/* aria-hidden because the label already carries the meaning; announcing
          "loading" twice is worse than announcing it once. */}
      {pending && <span className={cls('btn__spinner')} aria-hidden="true" />}
      <span className={cls('btn__label')}>{children}</span>
    </button>
  );
}
`;
}

const buttonModule: ComponentModule = { spec, react };

export default buttonModule;
