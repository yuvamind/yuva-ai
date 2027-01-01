/**
 * Dialog — Tier 1.
 *
 * Built on the native `<dialog>` element with `showModal()`, not on a div with
 * `role="dialog"`. That is the whole design decision, and it is worth stating
 * plainly because the div version is far more common:
 *
 *   - the browser enforces the focus trap, including for screen-reader virtual
 *     cursors, which a JS trap cannot do
 *   - everything outside becomes inert, so no `aria-hidden` bookkeeping
 *   - Escape works, as a cancellable `cancel` event
 *   - it renders in the top layer, so there is no z-index negotiation with
 *     sticky headers, and no portal
 *
 * Three things the element does NOT give you, which this component adds: body
 * scroll locking, backdrop-click dismissal, and explicit focus restoration.
 * Focus restoration is native in current browsers but implemented here anyway,
 * because the failure mode when it is missing -- a keyboard user dumped at the
 * top of the document -- is severe and silent.
 */

import type { UiTarget } from '../detect';
import { classHelper, styleImport } from '../spec';
import type { ComponentModule, ComponentSpec } from '../spec';

const spec: ComponentSpec = {
  name: 'Dialog',
  tier: 1,
  purpose:
    'Interrupts the user to collect a decision that cannot be deferred, and ' +
    'returns them exactly where they were.',

  anatomy: [
    { part: 'dialog', element: 'dialog', note: 'The native element. showModal() does the trapping and inerting.' },
    { part: 'dialog__panel', element: 'div', note: 'The visible card. Separate from the element so the backdrop can be clicked.' },
    { part: 'dialog__header', element: 'header', note: 'Holds the title and the close control.' },
    { part: 'dialog__title', element: 'h2', note: 'Referenced by aria-labelledby. Level is a prop, so heading order survives.' },
    { part: 'dialog__close', element: 'button', note: 'Icon-only, so it carries an explicit aria-label.' },
    { part: 'dialog__body', element: 'div', note: 'Scrolls independently when the content is tall.' },
    { part: 'dialog__footer', element: 'footer', note: 'Actions, primary last in reading order.' },
  ],

  props: [
    { name: 'open', type: 'boolean', default: '—', required: true, note: 'Controlled. The component never closes itself without telling you.' },
    { name: 'onClose', type: '(reason) => void', default: '—', required: true, note: 'Reason is "escape" | "backdrop" | "close-button", so a destructive flow can refuse the easy dismissals.' },
    { name: 'title', type: 'string', default: '—', required: true, note: 'The accessible name. There is no unnamed dialog.' },
    { name: 'titleLevel', type: '2 | 3 | 4', default: '2', required: false, note: 'So the dialog does not skip a heading level in its host page.' },
    { name: 'dismissible', type: 'boolean', default: 'true', required: false, note: 'False removes Escape, the backdrop and the close button together, so there is no half-dismissible state.' },
    { name: 'footer', type: 'ReactNode', default: '—', required: false, note: 'Actions. Rendered after the body in DOM order, which is also tab order.' },
    { name: 'children', type: 'ReactNode', default: '—', required: true, note: 'The body.' },
  ],

  variants: [
    { axis: 'size', values: ['sm', 'md', 'lg'], note: 'Max inline size only. Height is always content-driven and capped by the viewport.' },
  ],

  states: [
    { state: 'closed', visual: 'Not rendered in the top layer; the element is present but not open.', behaviour: 'No focus trap, no scroll lock, nothing inert.' },
    { state: 'open', visual: 'Panel over a scrim; the page behind does not scroll.', behaviour: 'Focus moves in, is trapped, and the background is inert.' },
    { state: 'dismissible', visual: 'Close button present.', behaviour: 'Escape and backdrop click both close.' },
    { state: 'non-dismissible', visual: 'No close button.', behaviour: 'Escape and backdrop are both ignored. The footer must then offer a way out.' },
    { state: 'overflowing', visual: 'The body scrolls; header and footer stay put.', behaviour: 'Only the body scrolls, so the actions never leave the screen.' },
  ],

  interaction: [
    'Opening moves focus into the dialog. The browser does this for showModal(); an element with autofocus wins if present.',
    'CLOSING RESTORES FOCUS to the element that opened it. Captured on open rather than inferred on close, because by then the trigger may be gone.',
    'Background scroll is locked while open. The native element does not do this, so it is done here and always undone, including when the component unmounts mid-open.',
    'A backdrop click is distinguished from a panel click by the event target being the dialog element itself, not by coordinate maths.',
    'Escape is handled through the native cancel event, and preventDefault()ed when not dismissible, so the browser does not close it behind the caller.',
    'Opening twice is a no-op rather than a thrown error: showModal() on an open dialog throws.',
  ],

  keyboard: [
    { keys: 'Escape', when: 'open and dismissible', does: 'Closes with reason "escape" and restores focus.' },
    { keys: 'Escape', when: 'open and not dismissible', does: 'Nothing. The cancel event is prevented.' },
    { keys: 'Tab', when: 'open', does: 'Cycles within the dialog. Enforced by the browser, not by a JS trap.' },
    { keys: 'Shift+Tab', when: 'on the first focusable', does: 'Wraps to the last. Native.' },
    { keys: 'Enter', when: 'on a footer action', does: 'Activates it. The action owns what happens next.' },
  ],

  a11y: {
    role: 'dialog, from the element. showModal() adds the modal semantics.',
    nameFrom: 'The title prop, via aria-labelledby pointing at the rendered heading. Never a placeholder.',
    aria: [
      'aria-labelledby references the title element by a generated id, so two dialogs on one page cannot collide.',
      'aria-modal is NOT set: showModal() already conveys it, and setting both has caused double announcements.',
      'The close button is icon-only and so carries aria-label="Close dialog".',
      'Nothing outside needs aria-hidden. The top layer makes the rest inert, which is stronger and has no cleanup.',
    ],
    focus: 'Trapped by the browser while open. Restored to the opening element on close, from a reference captured at open time.',
    announces: 'The name and role on open. Content that arrives later is the caller\'s to announce.',
  },

  responsive: [
    'Below 30rem the panel goes full-bleed with no radius: a floating card on a phone wastes the only space there is.',
    'The panel is capped at the space the dialog gives it, padding excluded, and the body scrolls, so the footer actions are always reachable.',
    'At 200% text zoom the panel grows with its text and the body scrolls rather than clipping.',
  ],

  content: [
    'The title is a question or a statement, never a single noun. "Delete three invoices?" beats "Confirm".',
    'The body states the consequence, including what cannot be undone.',
    'Footer verbs name the action: "Delete invoices", not "OK". The label is what a user reads before committing.',
    'The primary action is last in DOM order, which is also the tab order, so the dangerous one is not reached first.',
    'A 10x-length body scrolls; it does not push the footer off screen.',
  ],

  composition: {
    mayContain: ['Button', 'Field', 'Text', 'any Tier 0 or 1 component'],
    mayBeContainedBy: ['Nothing. It renders in the top layer regardless of where it is mounted.'],
    neverInside: [
      'Another Dialog. Stacked modals leave no way back; use one dialog with steps.',
      'A form that submits on Enter without an explicit submit button.',
    ],
  },

  doNot: [
    'Do not use a Dialog for a message the user does not have to act on. That is a toast or inline text.',
    'Do not make a destructive confirmation dismissible by backdrop click. An accidental click should not be a decision.',
    'Do not put the primary action first in DOM order. The tab order would reach the dangerous choice before the safe one.',
    'Do not render a Dialog conditionally with the open prop AND unmount it; pick one, or the focus restore reference is lost.',
    'Do not nest a second Dialog. Use steps inside one.',
  ],

  behaviours: [
    'overlay',
    'dismiss-escape',
    'dismiss-outside',
    'focus-trap',
    'focus-restore',
    'scroll-lock',
  ],

  tokens: [
    '--bg-elevated', '--text', '--text-muted', '--border', '--scrim',
    '--radius-lg', '--shadow-lg',
    '--space-2', '--space-3', '--space-4', '--space-6',
    '--text-lg', '--weight-semibold', '--focus-ring',
    '--dur-base', '--ease-out', '--container-narrow',
  ],

  dependsOn: ['Button'],

  css: `.dialog {
  /* The element itself is the backdrop catcher: it fills the top layer and the
     panel sits inside it. Clicking the element but not the panel is what
     "clicked outside" means, with no coordinate arithmetic. */
  padding: var(--space-4);
  border: 0;
  background: transparent;
  max-inline-size: 100%;
  max-block-size: 100%;
  inline-size: 100%;
  block-size: 100%;
  display: grid;
  place-items: center;
  /* NO overflow: hidden here. It was here briefly to stop a closed dialog
     catching clicks -- which the display:none rule below already does -- and it
     clipped the panel at 200% text zoom instead: measured as 2 elements losing
     content at 320px, which is WCAG 1.4.4. Anything that needs to scroll is
     the body, and it says so itself. */
}

.dialog:not([open]) { display: none; }

.dialog::backdrop {
  background: var(--scrim);
}

.dialog__panel {
  background: var(--bg-elevated);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  inline-size: 100%;
  max-inline-size: var(--container-narrow);
  /* 100% of the grid area, which already excludes the dialog's padding. An
     earlier 90vh ignored that padding, so at 200% text zoom the panel could be
     taller than the space it sat in and the content was clipped. Height stays
     content-driven below this cap, and the body scrolls past it. */
  max-block-size: 100%;
  display: flex;
  flex-direction: column;
  /* Entrance decelerates. Reduced motion removes it below. */
  animation: dialog-in var(--dur-base) var(--ease-out);
}

.dialog--sm .dialog__panel { max-inline-size: 24rem; }
.dialog--md .dialog__panel { max-inline-size: var(--container-narrow); }
.dialog--lg .dialog__panel { max-inline-size: 56rem; }

/* On a phone a floating card wastes the only space there is. */
@media (max-width: 30rem) {
  .dialog { padding: 0; }
  .dialog__panel {
    max-inline-size: 100%;
    max-block-size: 100%;
    block-size: 100%;
    border-radius: 0;
    border: 0;
  }
}

.dialog__header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  border-block-end: 1px solid var(--border);
  flex: none;
}

.dialog__title {
  font-size: var(--text-lg);
  font-weight: var(--weight-semibold);
  margin: 0;
  flex: 1;
}

.dialog__close {
  font: inherit;
  background: transparent;
  border: 0;
  color: var(--text-muted);
  cursor: pointer;
  padding: var(--space-2);
  margin: calc(var(--space-2) * -1);
  border-radius: var(--radius-lg);
  /* 44px target even though the glyph is small. */
  min-inline-size: 2.75rem;
  min-block-size: 2.75rem;
  display: grid;
  place-items: center;
  flex: none;
}
.dialog__close:hover { color: var(--text); }
.dialog__close:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}

.dialog__body {
  padding: var(--space-6);
  /* Only the body scrolls, so the footer actions never leave the screen. */
  overflow-y: auto;
  flex: 1;
}

.dialog__footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-6);
  border-block-start: 1px solid var(--border);
  flex: none;
}

@keyframes dialog-in {
  from { opacity: 0; transform: translateY(var(--space-2)); }
  to   { opacity: 1; transform: none; }
}

@media (prefers-reduced-motion: reduce) {
  .dialog__panel { animation: none; }
}
`,
};

function react(target: UiTarget): string {
  const ts = target.typescript;
  const t = (typed: string, plain = ''): string => (ts ? typed : plain);

  return `${styleImport(spec, target)}
import { useCallback, useEffect, useId, useRef } from 'react';
${ts ? "import type { ReactNode } from 'react';\n" : ''}
/**
 * Dialog — Tier 1. Generated by \`yuva ui add dialog\`.
 *
 * Contract: docs/components/Dialog.md.
 *
 * Built on the native <dialog> element. The browser enforces the focus trap and
 * makes everything outside inert, which a div with role="dialog" cannot do for
 * a screen reader's virtual cursor. What the element does not give us, and this
 * file adds: body scroll locking, backdrop-click dismissal, and explicit focus
 * restoration.
 *
 * Owned by this project. Edit freely, and fold changes back into the contract.
 */

${classHelper(target)}
${
  ts
    ? `
/** Why the dialog closed. A destructive flow can accept some and refuse others. */
export type DialogCloseReason = 'escape' | 'backdrop' | 'close-button';

export interface DialogProps {
  open: boolean;
  onClose: (reason: DialogCloseReason) => void;
  title: string;
  /** Keeps the dialog from skipping a heading level in its host page. */
  titleLevel?: 2 | 3 | 4;
  size?: 'sm' | 'md' | 'lg';
  /** False removes Escape, the backdrop and the close button together. */
  dismissible?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}
`
    : ''
}
export function Dialog({
  open,
  onClose,
  title,
  titleLevel = 2,
  size = 'md',
  dismissible = true,
  footer,
  children,
}${t(': DialogProps')}) {
  const ref = useRef${t('<HTMLDialogElement>')}(null);
  // Captured when the dialog OPENS, not read when it closes. By close time the
  // trigger may have unmounted, and document.activeElement is the dialog.
  const returnFocusTo = useRef${t('<HTMLElement | null>')}(null);
  // Generated, so two dialogs on one page cannot collide on the same id.
  const titleId = useId();

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    if (open) {
      returnFocusTo.current = document.activeElement${t(' as HTMLElement | null')};
      // showModal() throws if the dialog is already open, which React's
      // double-invoked effects in development make easy to hit.
      if (!node.open) node.showModal();

      // The native element does not lock background scroll. Restored in the
      // cleanup below, which also runs if the component unmounts while open.
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = previousOverflow;
      };
    }

    if (node.open) node.close();
    // Restore focus on the way out. Guarded, because the trigger may be gone.
    const target = returnFocusTo.current;
    if (target && document.contains(target)) target.focus();
    returnFocusTo.current = null;
    return undefined;
  }, [open]);

  // Escape reaches us as the native cancel event. Prevented when the dialog is
  // not dismissible, or the browser would close it without telling the caller
  // and React's \`open\` prop would describe something that is no longer true.
  const handleCancel = useCallback(
    (event${t(': React.SyntheticEvent')}) => {
      event.preventDefault();
      if (dismissible) onClose('escape');
    },
    [dismissible, onClose],
  );

  // "Outside" is the event target being the dialog element itself: the panel is
  // a child, so a click inside it never reaches here as the target. No
  // coordinate maths, which is what breaks on scaled or scrolled layouts.
  const handleClick = useCallback(
    (event${t(': React.MouseEvent<HTMLDialogElement>')}) => {
      if (!dismissible) return;
      if (event.target === ref.current) onClose('backdrop');
    },
    [dismissible, onClose],
  );

  const Heading = \`h\${titleLevel}\`${t(' as const as unknown as \'h2\'')};

  return (
    <dialog
      ref={ref}
      className={cls('dialog', \`dialog--\${size}\`)}
      aria-labelledby={titleId}
      onCancel={handleCancel}
      onClick={handleClick}
    >
      {/* The panel stops clicks reaching the element, which is how backdrop
          detection stays a target comparison rather than a hit test. */}
      <div className={cls('dialog__panel')}>
        <header className={cls('dialog__header')}>
          <Heading className={cls('dialog__title')} id={titleId}>
            {title}
          </Heading>
          {dismissible && (
            <button
              type="button"
              className={cls('dialog__close')}
              onClick={() => onClose('close-button')}
              aria-label="Close dialog"
            >
              {/* aria-hidden: the button's accessible name is the aria-label,
                  and announcing the glyph as well would be noise. */}
              <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                <path
                  d="M4 4l8 8m0-8l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </button>
          )}
        </header>

        <div className={cls('dialog__body')}>{children}</div>

        {/* After the body in DOM order, so tab order reaches the content before
            the actions, and the primary action last of all. */}
        {footer && <footer className={cls('dialog__footer')}>{footer}</footer>}
      </div>
    </dialog>
  );
}
`;
}

const dialogModule: ComponentModule = { spec, react };

export default dialogModule;
