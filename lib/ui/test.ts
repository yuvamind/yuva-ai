/**
 * Generate a behaviour test suite from a component spec.
 *
 * Framework-neutral, like the contract and the CSS: what a Dialog must DO is
 * the same in React and in Vue, so this is written once and every component
 * that declares a behaviour gets the matching test without anyone writing it.
 *
 * Two constraints shape the output.
 *
 * ONE: it must match the real `e2e` API, which takes goals in plain language
 * and has an agent drive the app. Goals are written as OUTCOMES rather than
 * click paths, because a path breaks the moment the UI moves. That is the
 * framework's own guidance and it is also why these tests can be generated at
 * all: an outcome is derivable from a contract, a click path is not.
 *
 * TWO: it must be economical. An `agent.act` step calls a model the first time
 * and again whenever the app changes enough to invalidate the recording, and
 * `yuva e2e` is doubly opt-in as a gate for exactly that reason. So this emits
 * a handful of high-value tests per component rather than one per contract
 * line. The selection is deliberate: each test here covers something a
 * screenshot cannot settle, which is the only reason to spend a model call.
 */

import type { ComponentSpec } from './spec';

interface GeneratedTest {
  name: string;
  /** Why this test is worth a model call. Emitted as a comment. */
  why: string;
  act?: string;
  assert: string;
  /** Contract section it enforces. */
  section: string;
}

/** The lowercase article-free noun used in goals, e.g. "dialog". */
const subject = (spec: ComponentSpec): string => spec.name.toLowerCase();

function keyboardTest(spec: ComponentSpec): GeneratedTest | null {
  // A component whose keys are all native (a plain button) still deserves one
  // test, because "reachable and operable by keyboard at all" is the thing that
  // regresses when someone wraps it in a div.
  const handled = spec.keyboard.filter((k) => !/^Tab$/.test(k.keys));
  if (handled.length === 0) return null;

  // Deduped: a contract legitimately lists one key twice under different
  // conditions -- Escape when dismissible and Escape when not -- and asking an
  // agent to "operate it using Escape, Escape" is a worse prompt for no gain.
  const keys = [...new Set(handled.map((k) => k.keys))].join(', ');
  return {
    name: `${subject(spec)}: operable with the keyboard alone`,
    why:
      'The keys are the contract. This is the check a screenshot cannot ' +
      'make, and it is what breaks when a control stops being a native element.',
    act:
      `reach the ${subject(spec)} using only the keyboard, never the mouse, and ` +
      `operate it using ${keys}`,
    assert:
      `the ${subject(spec)} responded to each key as its contract says, and every ` +
      `control that received focus showed a visible focus indicator at the time`,
    section: 'C7',
  };
}

function focusRestoreTest(spec: ComponentSpec): GeneratedTest | null {
  if (!spec.behaviours.includes('focus-restore')) return null;
  return {
    name: `${subject(spec)}: returns focus to whatever opened it`,
    why:
      'Dropping focus restoration strands a keyboard user at the top of the ' +
      'document after every interaction, and nothing about the page LOOKS wrong, ' +
      'so no visual check will ever catch it.',
    act: `open the ${subject(spec)} from a control, then close it with the Escape key`,
    assert: `keyboard focus returned to the exact control that opened the ${subject(spec)}`,
    section: 'C8',
  };
}

function focusTrapTest(spec: ComponentSpec): GeneratedTest | null {
  if (!spec.behaviours.includes('focus-trap')) return null;
  return {
    name: `${subject(spec)}: keeps focus inside while open`,
    why:
      'Focus escaping a modal lets a keyboard user operate controls they ' +
      'cannot see, behind a scrim.',
    act: `open the ${subject(spec)} and press Tab repeatedly, more times than it has controls`,
    assert:
      `focus never left the ${subject(spec)}, and cycled back to its first control ` +
      `instead of reaching the page behind it`,
    section: 'C8',
  };
}

function dismissTest(spec: ComponentSpec): GeneratedTest | null {
  if (!spec.behaviours.includes('dismiss-escape')) return null;
  const nonDismissible = spec.states.some((s) => s.state === 'non-dismissible');
  return {
    name: `${subject(spec)}: Escape is honoured, and refused where it should be`,
    why:
      'A half-dismissible overlay is the worst of both: the user learns ' +
      'Escape works, then loses data when it does not.',
    act:
      nonDismissible
        ? `press Escape on a dismissible ${subject(spec)}, then on one that is not dismissible`
        : `press Escape while the ${subject(spec)} is open`,
    assert: nonDismissible
      ? `the dismissible one closed and the non-dismissible one stayed open, offering ` +
        `a way out in its own actions`
      : `the ${subject(spec)} closed`,
    section: 'C6',
  };
}

function pendingTest(spec: ComponentSpec): GeneratedTest | null {
  if (!spec.behaviours.includes('pending')) return null;
  return {
    name: `${subject(spec)}: cannot fire its action twice`,
    why:
      'Idempotency. This is the "the customer was charged twice" test. ' +
      'Visual discouragement loses the race; the control must actually be inert.',
    act: `activate the ${subject(spec)} twice in quick succession while its action is still in flight`,
    assert:
      `the action ran exactly once, and the control was genuinely unavailable for ` +
      `the second attempt rather than merely looking busy`,
    section: 'C6',
  };
}

function disabledTest(spec: ComponentSpec): GeneratedTest | null {
  if (!spec.behaviours.includes('disabled')) return null;
  return {
    name: `${subject(spec)}: a disabled one is announced, not just greyed`,
    why:
      'Styling alone leaves the control in the tab order and announced as ' +
      'available, which is a worse experience than no styling at all.',
    act: `Tab through every control on the page and note which receive focus`,
    assert:
      `the disabled ${subject(spec)} was skipped entirely by Tab, and is announced ` +
      `as unavailable rather than as an ordinary control`,
    section: 'C8',
  };
}

function fiveStatesTest(spec: ComponentSpec): GeneratedTest[] {
  if (!spec.behaviours.includes('five-states')) return [];
  const tests: GeneratedTest[] = [
    {
      name: `${subject(spec)}: every data state is reachable`,
      why:
        'Shipping only the populated state is the commonest reason a demo ' +
        'looks finished and the product does not.',
      act: `reach the loading, empty, error and populated states of the ${subject(spec)} in turn`,
      assert:
        `each state explained itself and offered the action that resolves it, and the ` +
        `empty state matched its CAUSE — clearing a filter rather than creating a record ` +
        `when the emptiness came from filtering`,
      section: 'C5',
    },
  ];
  if (spec.behaviours.includes('preserve-scroll')) {
    tests.push({
      name: `${subject(spec)}: a partial load keeps your place`,
      why:
        'Replacing loaded rows with a spinner throws away scroll position, ' +
        'and a user who was reading row 200 is returned to row 1.',
      act: `scroll well down the ${subject(spec)}, then trigger a partial refresh or load more`,
      assert:
        `the rows already on screen stayed put and the scroll position was preserved; ` +
        `the new rows appeared without the view jumping`,
      section: 'C5',
    });
  }
  return tests;
}

function accessibleNameTest(spec: ComponentSpec): GeneratedTest | null {
  // Only worth a model call when the component actually has an icon-only
  // control, which is where the name usually goes missing.
  const iconOnly = spec.anatomy.some((p) => /close|icon|toggle/i.test(p.part));
  if (!iconOnly) return null;
  return {
    name: `${subject(spec)}: every icon-only control has a name`,
    why:
      'An icon button with no label is announced as "button", which tells a ' +
      'screen-reader user nothing about what it does.',
    assert:
      `every control in the ${subject(spec)} has a meaningful accessible name, and no ` +
      `control is announced as just "button"`,
    section: 'C8',
  };
}

/**
 * Build the suite. Order is deliberate: the keyboard test first, because if it
 * fails the rest are usually failing for the same reason.
 */
export function generateTests(spec: ComponentSpec): GeneratedTest[] {
  return [
    keyboardTest(spec),
    focusRestoreTest(spec),
    focusTrapTest(spec),
    dismissTest(spec),
    pendingTest(spec),
    disabledTest(spec),
    ...fiveStatesTest(spec),
    accessibleNameTest(spec),
  ].filter((t): t is GeneratedTest => t !== null);
}

/** Greedy word wrap. Returns the lines, without quoting or indenting. */
function wrapWords(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Render a long string as a quoted literal, wrapped and concatenated.
 *
 * The trailing space goes INSIDE the closing quote of each line but the last,
 * which is the only way a concatenated literal reads the same as the sentence
 * it came from. Putting it after the quote, or forgetting it, silently joins
 * two words -- and these strings are prompts, so a mangled one changes what the
 * agent is asked to do.
 */
function quoteWrapped(text: string, indent: string, width = 72): string {
  const lines = wrapWords(text, width - indent.length);
  const esc = (s: string): string => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  if (lines.length === 1) return `'${esc(lines[0])}'`;
  return lines
    .map((l, i) => `'${esc(l)}${i === lines.length - 1 ? '' : ' '}'`)
    .join(`\n${indent}  + `);
}

/** Render prose as a wrapped `//` comment block. */
function commentBlock(text: string, indent: string, width = 76): string {
  return wrapWords(text, width - indent.length - 3)
    .map((l) => `${indent}// ${l}`)
    .join('\n');
}

/** Render the suite as an `e2e` test file. */
export function renderTests(spec: ComponentSpec, route = '/'): string {
  const tests = generateTests(spec);
  if (tests.length === 0) return '';

  const body = tests
    .map((t) => {
      const lines = [
        `test('${t.name.replace(/'/g, "\\'")}', async ({ app, agent }) => {`,
        commentBlock(`${t.section}. ${t.why}`, '  '),
        `  await app.open('${route}');`,
        '',
      ];
      if (t.act) {
        lines.push('  await agent.act(');
        lines.push(`    ${quoteWrapped(t.act, '    ')},`);
        lines.push('  );');
      }
      lines.push('  await agent.assert(');
      lines.push(`    ${quoteWrapped(t.assert, '    ')},`);
      lines.push('  );');
      lines.push('});');
      return lines.join('\n');
    })
    .join('\n\n');

  return `/**
 * ${spec.name} behaviour. Generated by \`yuva ui add ${spec.name.toLowerCase()}\`
 * from the same spec as the component and its contract.
 *
 * Contract: docs/components/${spec.name}.md
 *
 * Every test here checks something NO SCREENSHOT CAN SETTLE — the keyboard
 * contract, focus restoration, idempotency, which data states exist. That is
 * the entire reason to spend a model call on it. Appearance is \`yuva gate
 * visual\`'s job and costs nothing per run.
 *
 * COST: each \`agent.act\` calls a model the first time and again whenever the
 * app changes enough to invalidate the recording; verified steps replay from
 * cache otherwise. \`yuva e2e cache stats\` shows what is cached. ${tests.length} test(s) here.
 *
 * Goals are written as OUTCOMES, not click paths, so they survive the UI
 * moving. Edit the route and the wording to match your app — the assertions are
 * the part worth keeping.
 */

import { test } from 'e2e';

// Add \`expect\` to this import when you assert against a real locator, e.g.
//   await expect(screen.getByRole('dialog')).toBeVisible();
// Those cost nothing per run, so prefer one wherever a selector can prove the
// point and leave the agent steps for what only judgement can settle.

${body}
`;
}
