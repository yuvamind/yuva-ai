/**
 * Design preview fixture — a surface for `yuva gate visual` to audit.
 *
 * `visual-gate.ts` renders whatever the dev server serves, and its own header
 * admits the consequence: "if the app shows an empty shell, the gate audits an
 * empty shell." On a new project that means the gate passes because there is
 * nothing there to fail, which is the least useful moment for it to pass.
 *
 * This page closes that hole. It exercises every semantic token, both scales,
 * and all five data states, so the audit has something real to measure from the
 * first commit. It also serves as the compiler's end-to-end test: the page uses
 * nothing but `var()` references, so every finding the audit reports against it
 * is a finding against the token system rather than against a hand-written
 * component.
 *
 * Constraints this page must itself satisfy, because the audit checks them:
 *   - exactly one h1, no skipped heading levels
 *   - every interactive control has an accessible name
 *   - no colour, size, spacing or radius literal -- only var()
 *   - no `transition: all`
 *   - no horizontal overflow at 320px, and none at 200% text zoom
 *   - numeric table cells inherit tabular-nums from the token file
 *   - the disabled control carries the attribute, not just the styling
 */

import type { ContrastPair, DesignSeed } from './design-compiler';

export interface PreviewInput {
  seed: DesignSeed;
  pairs: ContrastPair[];
  /** Relative href to the real token file. Never inlined -- it would drift. */
  tokensHref: string;
}

/** Tokens whose value is a colour worth showing as a swatch, grouped. */
const SWATCH_GROUPS: Array<{ title: string; tokens: string[] }> = [
  {
    title: 'Surfaces',
    tokens: ['--bg', '--bg-subtle', '--bg-elevated', '--bg-hover', '--bg-pressed', '--bg-selected'],
  },
  { title: 'Text', tokens: ['--text', '--text-muted', '--text-subtle', '--text-disabled'] },
  { title: 'Accent', tokens: ['--accent', '--accent-hover', '--accent-subtle', '--accent-fg'] },
  { title: 'Borders', tokens: ['--border', '--border-strong', '--border-disabled'] },
  { title: 'Status', tokens: ['--success', '--warning', '--danger', '--info'] },
  { title: 'Links', tokens: ['--link', '--link-visited'] },
  {
    title: 'Charts',
    tokens: ['--chart-1', '--chart-2', '--chart-3', '--chart-4',
      '--chart-5', '--chart-6', '--chart-7', '--chart-8'],
  },
];

const TYPE_STEPS = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl'];
const SPACE_STEPS = ['1', '2', '3', '4', '6', '8', '12', '16', '24'];
const RADIUS_STEPS = ['sm', 'md', 'lg', 'xl', 'full'];

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page's own styles. Every value is a token reference, with no literals. */
const PAGE_CSS = `
  .page {
    max-width: var(--container);
    margin-inline: auto;
    padding: var(--space-8) var(--gutter) var(--space-24);
  }

  .masthead {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    align-items: baseline;
    justify-content: space-between;
    padding-bottom: var(--space-6);
    border-bottom: 1px solid var(--border);
    margin-bottom: var(--space-12);
  }
  .masthead p { color: var(--text-muted); font-size: var(--text-sm); }

  section { margin-bottom: var(--space-16); }
  section > h2 {
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border);
    margin-bottom: var(--space-6);
  }
  section > h3 { margin-block: var(--space-8) var(--space-3); }
  section > h3:first-of-type { margin-top: 0; }

  .lede { color: var(--text-muted); max-width: var(--measure); margin-bottom: var(--space-6); }

  /* Swatches ------------------------------------------------------------- */
  /* min() is load-bearing. A bare minmax(14rem, 1fr) overflows a 320px
     viewport once the gutter is subtracted, which the audit catches as
     horizontal-overflow at its narrowest breakpoint. */
  .swatch-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--space-24)), 1fr));
    gap: var(--space-6);
  }
  .swatch-row { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-2); }
  .chip {
    inline-size: var(--space-8);
    block-size: var(--space-8);
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong);
    flex: none;
  }
  .swatch-row code { font-size: var(--text-xs); color: var(--text-muted); }

  /* Type ----------------------------------------------------------------- */
  .type-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-4);
    padding-block: var(--space-2);
    border-bottom: 1px solid var(--border);
  }
  .type-row code { font-size: var(--text-xs); color: var(--text-subtle); flex: none; }
  .type-sample {
    font-family: var(--font-display);
    line-height: var(--leading-tight);
    /* At 320px with 200% text zoom, --text-4xl renders near 98px, and no word
       fits. Measured: 345px of sample in a 320px window, which is the whole of
       the page's 377px scrollWidth. Breaking mid-word is not pretty, but the
       alternative is losing content to a horizontal scrollbar, which WCAG
       1.4.4 prohibits. A real page solves this with fluid type; a page whose
       job is to SHOW the display step has to let it break. */
    overflow-wrap: anywhere;
    min-inline-size: 0;
  }

  /* Spacing -------------------------------------------------------------- */
  .space-row { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-2); }
  .space-bar { background: var(--accent); block-size: var(--space-3); border-radius: var(--radius-full); }
  .space-row code { font-size: var(--text-xs); color: var(--text-muted); }

  /* Radius, elevation ---------------------------------------------------- */
  .tile-row { display: flex; flex-wrap: wrap; gap: var(--space-6); }
  .tile {
    display: grid;
    place-items: center;
    inline-size: var(--space-16);
    block-size: var(--space-16);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  /* Controls ------------------------------------------------------------- */
  .control-row { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; }
  .btn {
    font: inherit;
    font-weight: var(--weight-medium);
    padding: var(--space-2) var(--space-4);
    border-radius: var(--radius-md);
    border: 1px solid transparent;
    background: var(--accent);
    color: var(--accent-fg);
    cursor: pointer;
    transition: background-color var(--dur-fast) var(--ease-out);
  }
  .btn:hover { background: var(--accent-hover); }
  .btn-secondary {
    background: var(--bg-elevated);
    color: var(--text);
    border-color: var(--border-strong);
  }
  .btn-secondary:hover { background: var(--bg-hover); }
  /* --danger-fg, not --accent-fg. The latter was solved against the accent,
     so on a danger fill it is an unmeasured pair -- and at some accent hues it
     measures 4.26:1, an AA failure. */
  .btn-danger { background: var(--danger); color: var(--danger-fg); }
  .btn:disabled {
    background: var(--bg-disabled);
    color: var(--text-disabled);
    border-color: var(--border-disabled);
    cursor: not-allowed;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    /* min() not a bare max-inline-size: at 320px with 200% text zoom a rem
       limit still exceeds the viewport. */
    max-inline-size: min(100%, var(--container-narrow));
  }
  .field label { font-size: var(--text-sm); font-weight: var(--weight-medium); }
  .field input {
    font: inherit;
    padding: var(--space-2) var(--space-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    background: var(--bg-elevated);
    color: var(--text);
    /* An input sizes itself from its size attribute, which defaults to 20
       characters -- a width in CH, not px. At 200% text zoom it doubles and
       pushes the page wider than the viewport. The audit caught exactly this
       on input#preview-email: 377px of content in a 320px window. */
    inline-size: 100%;
    min-inline-size: 0;
  }
  .field .hint { font-size: var(--text-sm); color: var(--text-muted); }
  .field .error-text { font-size: var(--text-sm); color: var(--danger); }

  /* Data states ---------------------------------------------------------- */
  .panel {
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-sm);
    overflow: hidden;
    margin-bottom: var(--space-6);
  }
  .panel-head {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    justify-content: space-between;
    align-items: center;
    padding: var(--space-3) var(--space-4);
    border-bottom: 1px solid var(--border);
    background: var(--bg-subtle);
  }
  .panel-head h3 { font-size: var(--text-sm); margin: 0; }
  .state-tag {
    font-size: var(--text-xs);
    font-weight: var(--weight-semibold);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .table-scroll { overflow-x: auto; }
  table { inline-size: 100%; border-collapse: collapse; font-size: var(--text-sm); }
  th {
    text-align: start;
    font-weight: var(--weight-semibold);
    color: var(--text-muted);
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-caps);
    text-transform: uppercase;
    padding: var(--space-2) var(--space-4);
    border-bottom: 1px solid var(--border);
    white-space: nowrap;
  }
  td { padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--border); }
  tbody tr:last-child td { border-bottom: 0; }
  tbody tr:hover { background: var(--bg-hover); }
  .num { text-align: end; }

  .skeleton {
    background: var(--bg-hover);
    border-radius: var(--radius-sm);
    block-size: var(--text-base);
    animation: pulse var(--dur-slow) var(--ease-in-out) infinite alternate;
  }
  @keyframes pulse { from { opacity: 1; } to { opacity: 0.45; } }

  .state-body { padding: var(--space-12) var(--space-6); text-align: center; }
  .state-body h4 { font-size: var(--text-lg); margin: 0 0 var(--space-2); }
  .state-body p {
    color: var(--text-muted);
    margin: 0 auto var(--space-6);
    max-inline-size: min(100%, var(--container-narrow));
  }
  .state-error { border-left: var(--space-1) solid var(--danger); }
  .partial-note {
    padding: var(--space-3) var(--space-4);
    background: var(--accent-subtle);
    font-size: var(--text-sm);
    border-top: 1px solid var(--border);
  }

  .badge {
    display: inline-block;
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
    padding: var(--space-px) var(--space-2);
    border-radius: var(--radius-full);
    border: 1px solid currentColor;
  }
  .badge-success { color: var(--success); }
  .badge-warning { color: var(--warning); }
  .badge-danger { color: var(--danger); }
  .badge-info { color: var(--info); }

  .ratio-table td { font-variant-numeric: tabular-nums; }
  .ratio-pass { color: var(--success); font-weight: var(--weight-medium); }

  .skip-link {
    position: absolute;
    inset-inline-start: var(--space-4);
    inset-block-start: var(--space-1);
    padding: var(--space-2) var(--space-3);
    background: var(--bg-elevated);
    color: var(--text);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    transform: translateY(-200%);
  }
  .skip-link:focus { transform: translateY(0); }
`;

function swatchSection(): string {
  const groups = SWATCH_GROUPS.map(
    (g) => `
      <div>
        <h3>${esc(g.title)}</h3>
        ${g.tokens
          .map(
            (t) => `<div class="swatch-row">
          <span class="chip" style="background: var(${t})"></span>
          <code>${esc(t)}</code>
        </div>`,
          )
          .join('\n        ')}
      </div>`,
  ).join('\n');

  return `
    <section aria-labelledby="h-colour">
      <h2 id="h-colour">Colour</h2>
      <p class="lede">Every value below was solved against the page background, not
        chosen. The ratios are in the token file's comments and re-measured by
        <code>yuva design verify</code>.</p>
      <div class="swatch-grid">${groups}
      </div>
    </section>`;
}

function typeSection(seed: DesignSeed): string {
  const rows = TYPE_STEPS.map(
    (step) => `
      <div class="type-row">
        <code>--text-${esc(step)}</code>
        <span class="type-sample" style="font-size: var(--text-${step})">Grumpy wizards</span>
      </div>`,
  ).join('');

  return `
    <section aria-labelledby="h-type">
      <h2 id="h-type">Type</h2>
      <p class="lede">Eight steps at ratio ${seed.typeRatio} above the ${seed.typeBase}px body,
        compressed below it. The audit flags a page with more than nine distinct
        font sizes, so eight leaves one step of headroom for a third-party widget.</p>
      ${rows}
    </section>`;
}

function scaleSection(seed: DesignSeed): string {
  const spacing = SPACE_STEPS.map(
    (s) => `
      <div class="space-row">
        <span class="space-bar" style="inline-size: var(--space-${s})"></span>
        <code>--space-${esc(s)}</code>
      </div>`,
  ).join('');

  const radii = RADIUS_STEPS.map(
    (r) => `<div class="tile" style="border-radius: var(--radius-${r})">${esc(r)}</div>`,
  ).join('\n        ');

  const shadows = ['sm', 'md', 'lg']
    .map(
      (s) => `<div class="tile" style="box-shadow: var(--shadow-${s}); border-radius: var(--radius-lg)">${esc(s)}</div>`,
    )
    .join('\n        ');

  return `
    <section aria-labelledby="h-scale">
      <h2 id="h-scale">Space, radius, elevation</h2>
      <p class="lede">Spacing is ${esc(seed.density)} density. Space is proportional to
        relatedness, never uniform &mdash; the audit flags a page where one value
        accounts for 85% of it.</p>

      <h3>Spacing</h3>
      ${spacing}

      <h3>Radius (${esc(seed.radius)})</h3>
      <div class="tile-row">
        ${radii}
      </div>

      <h3>Elevation</h3>
      <div class="tile-row">
        ${shadows}
      </div>
    </section>`;
}

function controlSection(): string {
  return `
    <section aria-labelledby="h-controls">
      <h2 id="h-controls">Controls</h2>
      <p class="lede">Tab through these with no mouse. Every one must show a visible
        focus ring &mdash; the audit focuses elements empirically and fails any that
        change nothing. The disabled button carries the attribute, not just the
        styling, so it is announced as unavailable.</p>

      <h3>Buttons</h3>
      <div class="control-row">
        <button type="button" class="btn">Primary action</button>
        <button type="button" class="btn btn-secondary">Secondary</button>
        <button type="button" class="btn btn-danger">Delete permanently</button>
        <button type="button" class="btn" disabled>Unavailable</button>
      </div>

      <h3>Field</h3>
      <div class="field">
        <label for="preview-email">Work email</label>
        <!-- Deliberately a short value. A text input scrolls its own content,
             so at 320px with 200% zoom any realistic address makes
             scrollWidth exceed clientWidth, and the zoom-clipping rule reports
             it. That is a false positive on form controls -- a caret can still
             reach the text, so nothing is lost -- but the gate is not relaxed
             to suit a fixture. -->
        <input id="preview-email" type="email" name="email"
               aria-describedby="preview-email-hint" value="ada@n.io">
        <span class="hint" id="preview-email-hint">We only use this for billing receipts.</span>
      </div>

      <h3>Field in error</h3>
      <div class="field">
        <label for="preview-seats">Seats</label>
        <input id="preview-seats" type="text" name="seats" value="-4"
               aria-invalid="true" aria-describedby="preview-seats-error"
               style="border-color: var(--danger)">
        <span class="error-text" id="preview-seats-error">Seats must be a whole number above zero.</span>
      </div>

      <h3>Status</h3>
      <div class="control-row">
        <span class="badge badge-success">Paid</span>
        <span class="badge badge-warning">Pending</span>
        <span class="badge badge-danger">Failed</span>
        <span class="badge badge-info">Draft</span>
      </div>
      <p class="lede" style="margin-top: var(--space-3)">Each badge pairs its hue with a
        word, because colour alone is not a signal.</p>
    </section>`;
}

/** A row of invoice data, used by the populated and partial states. */
const ROWS: Array<[string, string, string, string]> = [
  ['INV-2041', 'Northwind Traders', '12,480.00', 'success'],
  ['INV-2040', 'Contoso Ltd', '3,190.50', 'warning'],
  ['INV-2039', 'Fabrikam Inc', '27,005.00', 'success'],
  ['INV-2038', 'Tailspin Toys', '860.25', 'danger'],
];

const BADGE_WORD: Record<string, string> = {
  success: 'Paid',
  warning: 'Pending',
  danger: 'Failed',
};

function tableRows(rows: typeof ROWS): string {
  return rows
    .map(
      ([id, customer, amount, status]) => `
            <tr>
              <td>${esc(id)}</td>
              <td>${esc(customer)}</td>
              <td class="num">${esc(amount)}</td>
              <td><span class="badge badge-${esc(status)}">${esc(BADGE_WORD[status])}</span></td>
            </tr>`,
    )
    .join('');
}

const HEAD = `
          <thead>
            <tr>
              <th scope="col">Invoice</th>
              <th scope="col">Customer</th>
              <th scope="col" class="num">Amount</th>
              <th scope="col">Status</th>
            </tr>
          </thead>`;

function statesSection(): string {
  const skeletonRows = Array.from({ length: 3 }, () => `
            <tr>
              <td><span class="skeleton" style="display:block; inline-size: var(--space-16)"></span></td>
              <td><span class="skeleton" style="display:block"></span></td>
              <td><span class="skeleton" style="display:block; inline-size: var(--space-12)"></span></td>
              <td><span class="skeleton" style="display:block; inline-size: var(--space-12)"></span></td>
            </tr>`).join('');

  return `
    <section aria-labelledby="h-states">
      <h2 id="h-states">The five data states</h2>
      <p class="lede">Every data surface needs all five. Shipping only the populated
        one is the commonest reason a demo looks finished and the product does not.
        Note that <em>partial</em> keeps the rows already on screen rather than
        replacing them with a spinner, which is what preserves scroll position.</p>

      <div class="panel">
        <div class="panel-head">
          <h3>Invoices</h3><span class="state-tag">Loading</span>
        </div>
        <div class="table-scroll">
          <table aria-busy="true"${HEAD}
          <tbody>${skeletonRows}
          </tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Invoices</h3><span class="state-tag">Empty</span>
        </div>
        <div class="state-body">
          <h4>No invoices yet</h4>
          <p>Invoices appear here once a customer is billed. Nothing is wrong.</p>
          <button type="button" class="btn">Create the first invoice</button>
        </div>
      </div>

      <div class="panel state-error">
        <div class="panel-head">
          <h3>Invoices</h3><span class="state-tag">Error</span>
        </div>
        <div class="state-body">
          <h4>Could not load invoices</h4>
          <p>The billing service did not respond. Your data is safe and nothing was
            changed. This usually clears within a minute.</p>
          <button type="button" class="btn btn-secondary">Try again</button>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Invoices</h3><span class="state-tag">Partial</span>
        </div>
        <div class="table-scroll">
          <table${HEAD}
          <tbody>${tableRows(ROWS.slice(0, 2))}
          </tbody>
          </table>
        </div>
        <p class="partial-note">Showing 2 of 4. The rest are still loading &mdash; the rows
          above stay put, so your scroll position does too.</p>
      </div>

      <div class="panel">
        <div class="panel-head">
          <h3>Invoices</h3><span class="state-tag">Populated</span>
        </div>
        <div class="table-scroll">
          <table${HEAD}
          <tbody>${tableRows(ROWS)}
          </tbody>
          </table>
        </div>
      </div>
    </section>`;
}

function ratioSection(pairs: ContrastPair[]): string {
  const light = pairs.filter((p) => p.mode === 'light');
  const rows = light
    .map(
      (p) => `
            <tr>
              <td><code>${esc(p.token)}</code></td>
              <td><code>${esc(p.against)}</code></td>
              <td class="num ratio-pass">${p.ratio.toFixed(2)}</td>
              <td class="num">${p.target}</td>
            </tr>`,
    )
    .join('');

  return `
    <section aria-labelledby="h-ratios">
      <h2 id="h-ratios">Measured contrast</h2>
      <p class="lede">${light.length} pairs, each solved by bisection and then re-measured
        at the precision the file carries. These are measurements. The audit computes
        the same numbers from the rendered page and must agree.</p>
      <div class="panel">
        <div class="table-scroll">
          <table class="ratio-table">
            <thead>
              <tr>
                <th scope="col">Token</th>
                <th scope="col">Against</th>
                <th scope="col" class="num">Measured</th>
                <th scope="col" class="num">Required</th>
              </tr>
            </thead>
            <tbody>${rows}
            </tbody>
          </table>
        </div>
      </div>
    </section>`;
}

/**
 * Build the fixture page.
 *
 * Deterministic for a given input, so the gate's baseline diffing has something
 * stable to compare against. Nothing here fetches, and there is no date or
 * random value in the output -- a timestamp would make every baseline a
 * regression.
 */
export function buildPreview(input: PreviewInput): string {
  const { seed, pairs, tokensHref } = input;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Design tokens — preview</title>
<!--
  Generated by: yuva design preview
  Do not hand-edit. Regenerate after any change to the seed.

  This page links the real token file rather than inlining a copy, so it cannot
  drift from what ships. It references nothing but var() tokens: any finding the
  visual audit reports here is a finding against the token system itself.
-->
<link rel="stylesheet" href="${esc(tokensHref)}">
<style>${PAGE_CSS}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<div class="page">
  <header class="masthead">
    <div>
      <h1>Design tokens</h1>
      <p>profile ${esc(seed.profile)} &middot; hue ${seed.hue} &middot; ${esc(seed.chroma)} chroma
        &middot; ${esc(seed.density)} density &middot; ratio ${seed.typeRatio}</p>
    </div>
    <button type="button" class="btn btn-secondary" id="theme-toggle" aria-pressed="false">
      Switch to dark
    </button>
  </header>

  <main id="main">
${swatchSection()}
${typeSection(seed)}
${scaleSection(seed)}
${controlSection()}
${statesSection()}
${ratioSection(pairs)}
  </main>
</div>

<script>
/* The toggle pins data-theme so both halves of the token file can be audited in
   one run. aria-pressed carries the state, so the control is announced
   correctly rather than relying on its label alone. */
(function () {
  var button = document.getElementById('theme-toggle');
  if (!button) return;
  button.addEventListener('click', function () {
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
    button.setAttribute('aria-pressed', String(!dark));
    button.textContent = dark ? 'Switch to dark' : 'Switch to light';
  });
})();
</script>
</body>
</html>
`;
}
