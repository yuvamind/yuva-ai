/**
 * Emit a component's twelve-section contract from its spec.
 *
 * The standard's rule is that the contract is written BEFORE the implementation,
 * because "a contract written afterwards documents whatever got built and
 * enforces nothing". Generating both from one spec satisfies that rule in a
 * stronger form than a human writing the document first: the contract and the
 * code cannot disagree, because neither is the source. The spec is.
 *
 * The emitted document is the project's to edit. If it is edited, the code it
 * describes is no longer generated from the same source, which is exactly the
 * situation the header warns about.
 */

import type { ComponentSpec } from './spec';

/** A markdown table from a header row and body rows. Escapes pipes. */
function mdTable(headers: string[], rows: string[][]): string {
  const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ];
  return lines.join('\n');
}

const bullets = (items: string[]): string =>
  items.length === 0 ? '_None._' : items.map((i) => `- ${i}`).join('\n');

export interface ContractContext {
  /** Where the component source was written, for the cross-reference. */
  sourcePath: string;
  /** Where its stylesheet was written. */
  stylePath: string;
  /** Where its behaviour test was written, if one was. */
  testPath?: string;
  /** Framework the source targets, named so a reader is not guessing. */
  framework: string;
}

export function renderContract(spec: ComponentSpec, ctx: ContractContext): string {
  const tierNote =
    spec.tier === 0
      ? 'Tier 0 — a primitive. Takes no data and must never fetch.'
      : spec.tier === 1
        ? 'Tier 1 — composes primitives. Takes data as props and must never fetch.'
        : 'Tier 2 — a pattern. May fetch, and owns its own loading and error states.';

  return `# ${spec.name}

> **Generated** by \`yuva ui add ${spec.name.toLowerCase()}\` from a single spec,
> together with the implementation. Both come from the same source, so this
> document cannot drift from the code while that stays true.
>
> Editing either by hand breaks that link. When you do, say so here, because
> from then on this file is the contract of record and nothing checks it.
>
> | | |
> |---|---|
> | Implementation | \`${ctx.sourcePath}\` |
> | Styles | \`${ctx.stylePath}\` |${
   ctx.testPath ? `\n> | Behaviour test | \`${ctx.testPath}\` |` : ''
 }
> | Framework | ${ctx.framework} |
> | Tier | ${spec.tier} |

${tierNote}

Rules this contract answers to: \`.yuva/standards/componentcontracts.md\` (behaviour),
\`.yuva/standards/designsystem.md\` (taste).

---

## C1. Purpose

${spec.purpose}

## C2. Anatomy

Outermost first. These names bind the CSS class, the test selector and any slot,
so renaming a part here is a breaking change to all three.

${mdTable(['Part', 'Element', 'Notes'], spec.anatomy.map((p) => [`\`${p.part}\``, `\`${p.element}\``, p.note]))}

## C3. API

${mdTable(
  ['Prop', 'Type', 'Default', 'Required', 'Notes'],
  spec.props.map((p) => [
    `\`${p.name}\``,
    `\`${p.type}\``,
    p.default === '—' ? '—' : `\`${p.default}\``,
    p.required ? 'yes' : 'no',
    p.note,
  ]),
)}

**Escape hatches.** Remaining props spread onto the root element, so a caller can
pass \`data-*\`, \`aria-*\` and event handlers without this API growing. \`className\`
is deliberately NOT accepted: a caller who can inject classes can inject colour
literals, which is the hole the whole token system exists to close.

## C4. Variants and sizes

${spec.variants.length === 0 ? '_No variants. This component has one form._' : ''}${spec.variants
    .map(
      (v) => `**${v.axis}** — a closed set: ${v.values.map((x) => `\`${x}\``).join(', ')}.

${v.note}`,
    )
    .join('\n\n')}

${
  spec.variants.length > 1
    ? `**Invalid combinations.** None are prevented by the types; the ones that are a mistake are listed in C12.`
    : ''
}

## C5. States

Every state changes something visually AND something behaviourally. A state that
only changes appearance is styling, not a state.

${mdTable(['State', 'Visual', 'Behaviour'], spec.states.map((s) => [`\`${s.state}\``, s.visual, s.behaviour]))}

## C6. Interaction contract

${bullets(spec.interaction)}

## C7. Keyboard contract

Every key this component handles. A component that handles none must say so
explicitly, so a reviewer can tell "none" from "nobody considered it".

${mdTable(['Keys', 'When', 'Does'], spec.keyboard.map((k) => [`\`${k.keys}\``, k.when, k.does]))}

## C8. Accessibility contract

Target: WCAG 2.2 AA.

- **Role** — ${spec.a11y.role}
- **Accessible name** — ${spec.a11y.nameFrom}
- **Focus** — ${spec.a11y.focus}
- **Announcements** — ${spec.a11y.announces}

**ARIA**

${bullets(spec.a11y.aria)}

## C9. Responsive contract

${bullets(spec.responsive)}

Verified at 320px and at 200% text zoom, which are the two the visual gate
renders. They fail differently: 320px is a layout problem, 200% zoom is a
px-versus-rem problem.

## C10. Content rules

${bullets(spec.content)}

## C11. Composition

**May contain**

${bullets(spec.composition.mayContain)}

**May be contained by**

${bullets(spec.composition.mayBeContainedBy)}

**Must never nest inside**

${bullets(spec.composition.neverInside)}

${spec.dependsOn.length > 0 ? `**Depends on** ${spec.dependsOn.map((d) => `\`${d}\``).join(', ')} — generated alongside this component.` : ''}

## C12. Do not

Expected misuses, named here so a reviewer can link to a line instead of
re-arguing the case.

${bullets(spec.doNot)}

---

## Tokens used

Only semantic tokens, never a primitive like \`--n-500\`: a primitive hard-codes a
ramp position and defeats the point of having tokens. Checked by the
\`design-contract\` plugin gate.

${spec.tokens.map((t) => `\`${t}\``).join(' · ')}

## Verification

| Check | How |
|---|---|
| Contrast | Solved by \`yuva design init\`, re-measured by \`yuva design verify\` |
| Rendered appearance | \`yuva gate visual\` at 320 / 375 / 768 / 1440, light and dark |
| Keyboard and focus | ${ctx.testPath ? `\`yuva e2e\` — \`${ctx.testPath}\`` : 'drive the app with no mouse'} |
| Tokens and literals | \`yuva gates\` (the \`design-contract\` rule) |

The behaviour in C6, C7 and C8 is the part no screenshot can settle. A visual
pass on this component is not evidence that it works.
`;
}
