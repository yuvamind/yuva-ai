# Cut — deeper than "the design core" — and rename, with the registry left untouched

**Ship one binary that does three things: compile a provably-accessible token system from one
seed, block a write that violates it, and fail CI when the rendered page or the UI source
violates it. 7,246 of the 22,662 lines in `index.ts` + `lib/` + `bin/` survive. 3,622 are
frozen with a written revival condition. 11,794 are tagged, pushed to an archive branch and
deleted from `main`. `yuva-ai` is never published again — 2.5.1 stays the last version forever
and gets `npm deprecate` pointing at the new name.**

The deeper cut is the part that matters. "Cut to the design/enforcement core" would keep
`yuva scan security` and the generic gate dispatcher, and neither is in the sentence above. A
secrets scanner competes with gitleaks and Dependabot; lint/typecheck/test/build detection
competes with every CI template ever written. Both are deterministic and both work. Neither is
yours in any defensible sense, and each one you keep is a clause in the README that makes the
one sentence longer.

**One component survives the deep cut that an earlier version of this plan deleted, and the
reversal matters enough to state up front.** `yuva hook pretooluse` stays — but repointed. The
path deny-list it runs today *is* expressible in a vendor's own hook config, so that part goes
with `enforcement-rules.ts`. What is not expressible anywhere else is evaluating
`colour-literal` / `primitive-token` / `undeclared-token` **against the content of a pending
write**: a vendor hook config matches paths, it cannot run your contract rules over a file that
does not exist on disk yet. That capability is also the only thing in 22,662 lines that enforces
anything when the model does not cooperate — the harness denies the write before the model
acts — which is the first of the two filters this whole recommendation is built on. Cutting it
and rebuilding it a week later, as the first draft of this plan did, failed its own test. So the
66-line hook ships, rewritten to call the shipped contract rules, and it is the fifth verb.

Three further exceptions to the deep cut are mechanical rather than strategic — the gate
dispatcher, the programmatic entry point, and a 70-line framework-detection helper the first run
needs. All are in the SHIP table with the trim named.

---

## Assumptions, stated rather than smuggled

- "Design/enforcement core" in your question means Layer A minus the generic tooling. I am
  narrowing it further than that, with one addition, and saying so.
- `tokengate` is a recommended name, not a verified reservation. Run `npm view tokengate`
  and `npm view designgate` before committing; if both are taken, `tokengate-cli` works and
  `yuva-design` is the fallback that needs no check.
- Renaming the GitHub repo keeps history, the star, CI, release tags, and redirects the old
  URL. That is standard GitHub behaviour and is why the rename costs nothing.
- Every line count below is `wc -l` on the current tree. The source universe is
  `index.ts` + `lib/**` + `bin/**` = **82 files, 22,662 lines**, and `tests/**` =
  **8,985 lines** on top of that. Your "22,500" is `lib/` + `bin/` only; it omits
  `index.ts`, which turns out to matter (see SHIP).

---

## Why this is the call

Two facts bind everything.

**Fact one: zero external users means no feature in this package has evidence behind it.**
Not Layer B, and not the design compiler either. So the choice cannot be "keep the half the
users want" — there are no users. It has to be decided on properties of the artifact. Two
properties survive that filter:

1. **Does it keep working when the model does not cooperate?** `yuva gate visual` opens
   Chromium and reads computed styles; the page either overflows at 320px or it does not.
   `yuva hook pretooluse` returns `permissionDecision: deny` and the harness blocks the write
   whatever the model intended. The mandated eleven-step agent chain has no mechanism at all —
   nothing in 22,662 lines can detect that step three was skipped. "Swarm mode is the DEFAULT"
   is worse than inert: if the model complies, token spend multiplies for work one session
   usually does better; if it does not, your headline feature is a paragraph of markdown.
2. **Does its value depend on someone else's roadmap?** Layer B's value is a strictly
   decreasing function of Claude Code's and Cursor's release notes, and the past year has
   already taken skills, plugins, subagents, hooks, output styles and `AGENTS.md` itself.
   You are maintaining, part-time and unpaid, a worse version of features three funded
   teams ship bundled. The design compiler's value does not move when they ship: OKLCH
   still exceeds sRGB, the browser still clips, clipping still changes luminance, so the
   analytic inverse of the WCAG formula is still wrong for exactly the saturated accents
   real products use. That is a fact about colour spaces, not about a vendor's quarter.

Note that the hook passes filter 1 outright and filter 2 in the only form that counts: the
*mechanism* (PreToolUse) is a vendor's, and vendors will keep it, because they shipped it as a
general extension point. The *rule* it runs is yours and the vendor has no way to run it.

**Fact two: one part-time maintainer with 88 bursty commits — one in August — means the
binding constraint is attention, not code.** Attention is spent per *surface*, not per line.
Twenty platform config generators is twenty things that break when a vendor renames a file.
Sixteen agent prompts is sixteen documents that drift from the standards they cite. A
file-based task bus with a 30-minute lease ceiling is a distributed-systems surface you own
forever. The package is a dozen products with one maintainer each at 8% time, which is the
configuration most reliably producing a dead repo in six months.

After the cut the public surface is one binary and five verbs — `init`, `check`, `preview`,
`show`, `hook` — three of which are the product. That is the maintenance contract, and it is
why this holds up in six months rather than only this week.

---

## The strongest case against me

**"The design compiler also has zero users. You are inferring product-market fit from
technical novelty — precisely the mistake you say Layer B made."**

Correct, and I will not dodge it. Nothing here says the compiler will find users. The claim
is narrower: the cut is cheap and the keep is expensive and compounding. If the compiler
fails, you have lost a week and still own every line on a tagged branch. If you keep
everything, you lose six months to dependency bumps across twelve subsystems, still have
zero users, and by then the comparison is against a better-integrated vendor native.

One asymmetry is not about taste. The compiler's claim is a **number** — "60 contrast pairs
solved and measured, none estimated" — plus judgments no checker emits ("accent hue 162.2
is 12 degrees from `--success` (150); the primary action and the success state will read as
the same colour, and no contrast rule will catch it"). A numeric claim is the only kind that
distributes with no marketing budget: it fits inside a failing CI check, a PR comment and a
diff. The sixteen-agent chain's claim is "trust this ordering," which needs a conference
talk you are not going to give.

**But the number has to be true in the engine, not only in my own arithmetic.** That is the
sharpest hole in this plan, it gets its own section below, and — this is the single most
important scheduling change in the week — **it is measured in Session 1, before anything is
deleted, as a go/no-go on the rest of the plan.** The honest version of the sentence above is
weaker than the README's: today, every ratio in the repo — at compile time *and* at audit
time — is computed by one Node function over a modelled sRGB clip, and nothing in 22,662 lines
has ever compared that model to a pixel Chromium painted.

### The claim's real foundation, and the gap in it

`measure()` (`lib/design-compiler.ts:219-225`) calls `contrastRatio` from `design-audit`, and
`solveLightness` calls `measure()` inside the bisection loop (line 390) and again on the
rounded emitted string (lines 403-411). So:

- A test that "recomputes each emitted pair in Node" re-runs the identical arithmetic that
  chose the value. It is a tautology and can only fail where the solver already records a
  `shortfall` (line 416). On its own it proves nothing.
- `encodeSrgb` (`lib/design-audit.ts:21-24`) is `Math.min(255, Math.max(0, …))` per channel —
  a **model** of gamut clipping, not an observation of one. The compiler's own premise
  (lines 20-24: "the browser clips the channels … measuring the post-clip value at each step
  folds the gamut boundary into the search") is a claim about Chromium that is nowhere
  checked against Chromium.
- The rendered gate does not close the gap either: Chrome returns `oklch()` colours from
  `getComputedStyle` verbatim rather than resolving to rgb — the code says so at
  `design-audit.ts:28-31` — so the gate re-derives contrast through the *same* Node model.
  Screenshots are captured (`visual-gate.ts:370`) and never pixel-sampled.

So two tests ship, and only the second one is load-bearing:

1. **Emission test (non-circular, cheap).** Parse the emitted `tokens.css` as text, pull
   every `--token: oklch(...)` plus its declared background, and recompute. This does *not*
   test the solver; it tests the **emitter** — a literal left in the template, a dark-mode
   override that was never solved, an alpha variant, a token renamed in one block and not
   the other. That class of defect is real and the solver's own record cannot see it.
2. **Chromium calibration test (the one that makes "measured" honest).** Render a swatch
   grid of every emitted token in Chromium, and for each colour read the engine's own
   conversion back out: `ctx.fillStyle = '<the oklch string>'; ctx.fillRect(…);
   ctx.getImageData(…)` inside `page.evaluate`, which returns 8-bit sRGB the engine produced.
   Assert each channel within **1/255** of `oklchToRgb`'s output and each ratio within
   **0.05**, across three seeds chosen to span the risk: one high-chroma accent that forces
   the gamut boundary, one near-neutral, one hue near the sRGB-cusp (blue-violet). One caveat
   stated rather than hidden: canvas and the compositor are not guaranteed to be the same
   conversion path, so the harness also samples one screenshot swatch per hue family; if the
   two disagree, the screenshot wins and the canvas path is dropped. This is ~80 lines, it
   runs in the existing gate harness, and it converts the product's central claim from "my
   model says so" to "the engine agrees to within a code value."

**Both are runnable today, on the intact tree.** `lib/visual-runner.ts` already holds an open
page, `compile()` is already exported from the compiler, `oklchToRgb` is already exported from
the audit module. There is therefore no reason — and, given this plan's own ordering rule, no
defence — for measuring the claim after the deletion. It moves to Session 1, ahead of the
restore rehearsal and ahead of every irreversible step, and it is the only item in the week with
the authority to halt the week.

### The maintenance risk, answered properly

The honest objection is that the visual gate is the most expensive thing in the repo to
maintain: Playwright, Chromium, and twenty computed-style rules against arbitrary apps. Two
answers that look like mitigations are already the shipped status quo and therefore mitigate
nothing — `playwright` is in `devDependencies` only and `lib/visual-gate.ts:164-172` already
resolves it from the target project first; baselines are already off unless the user supplies
a `baseline` block (`lib/visual-fixtures.ts:136`). Claiming either as a 1.0 decision would be
taking credit for code that already exists. The actual exposure is that verdicts are read out
of a Chromium the maintainer does not control. That gets three real answers:

- **Tier the rules by engine dependence, in the docs and in the output.** Of the twenty ids
  in `RULE_SEVERITY` (`lib/design-audit.ts:222-243`), sixteen are arithmetic over computed
  values and are engine-independent *in the layout sense*: `generic-accent`, `low-contrast`,
  `focus-suppressed`, `heading-order`, `missing-alt`, `missing-accessible-name`,
  `pure-surface`, `type-scale-sprawl`, `grey-sprawl`, `flat-shadow`, `transition-all`,
  `uniform-spacing`, `radius-sprawl`, `no-tabular-nums`, `div-as-button`,
  `no-reduced-motion`. Four depend on the layout engine or the runtime:
  `horizontal-overflow`, `zoom-overflow`, `zoom-clipping`, `console-error`. Those four are
  the only ones where "it passes for me" is a legitimate bug report. The tiering crosses the
  severity line: those four are all `error`, so **6 of the 10 blocking rendered rules are
  layout-engine-independent** and 4 are not. Said precisely: `low-contrast` is independent of
  *layout* but not of the engine's **colour** conversion, which is exactly what the Session-1
  calibration measurement pins. A rule is only as engine-independent as the model underneath it
  has been checked to be.
- **Stamp the environment into every report.** Browser build string, Playwright version,
  rule-table hash and the calibration run's last-measured maximum channel deviation, in the
  console summary and in the JSON artifact. A bug report that carries them is reproducible;
  one that does not gets a one-line reply asking for them.
- **Check the Playwright version in code, and declare the tested range.** Playwright stays
  in `devDependencies` — see "What I am explicitly not doing". The change from today's code
  is that `resolvePlaywright()` reads the resolved module's version and prints a **warning**
  when it falls outside a `TESTED_PLAYWRIGHT` constant that CI keeps honest. Today there is
  no version check at all; an incompatible Playwright surfaces as a confusing rule failure.
  Node 20/22/24 and the dev servers actually tested go in `SUPPORT.md`; everything else is
  "unsupported, patches welcome." Written-down scope is how a solo maintainer says no without
  arguing.

And note what genuinely needs no browser: `grep -c playwright lib/design-compiler.ts
lib/design-audit.ts` returns 0 and 0, the static contract lint (`lib/design-contract.ts`) never
opens a browser, and neither does the hook. So `tokengate init`, `tokengate hook pretooluse` and
the `contract` gate run anywhere Node runs. That is not a footnote: it is a whole shipped mode
with its own exit codes and its own fail-closed predicate, specified below, because a
design-system repo with no app to boot is the most likely early adopter of a token compiler and
it must be able to get a green run that actually enforced something.

### What I am explicitly not doing, and why

**Not moving Playwright to `peerDependencies`.** It looks like the clean way to declare a
tested range and it is a regression. npm 7+ installs peer dependencies automatically, and the
`playwright` package (unlike `playwright-core`) downloads browser binaries in its install
script — so `npm i -D tokengate` would pull a Chromium even for the user who only wants
`tokengate init`, which needs no browser at all. Worse, a target project pinned to an older
Playwright would get an **ERESOLVE install failure**, which happens before any of my code can
print anything. `peerDependenciesMeta: { playwright: { optional: true } }` would avoid the
auto-install but still risks the resolution conflict, and buys nothing over the in-code
version check. Today's arrangement — `devDependencies`, resolved from the target first, with
a clear status and install command when absent (`lib/visual-gate.ts:551-562`) — stays.

The cost of that choice is that **the browser has to be installed by whoever runs the gate**,
and the GitHub Action is where that bill lands. It is paid explicitly below, not assumed away.

---

## What happens to every component

Three outcomes, and the arithmetic reconciles exactly: every one of the 82 source files is in
exactly one bucket. A file that is partly kept is listed under SHIP with the trimmed subset
named, because pretending a 295-line dispatcher is atomic is how the plan breaks on contact.

### SHIP — in the new package, documented, supported, tested

| Path | Lines | Note |
|---|---|---|
| `lib/design-compiler.ts` | 1,340 | Seed → tokens. Bisection solver, post-clip re-measurement, hue-collision judgments. The product. |
| `lib/design-audit.ts` | 1,012 | The rendered-rule table (20 ids, **10 error / 10 warn**), `contrastRatio`, `oklchToRgb`, banned-accent matching. Shared by compiler and gate — which is why it is the single point the calibration measurement pins. |
| `lib/design-contract.ts` | 465 → ~500 | The static half of enforcement: validates `docs/design-contract.json` and lints the UI source it declares — 9 rules (7 error / 2 warn) including `colour-literal`, `primitive-token`, `undeclared-token`, `tier-violation`. **Edited:** the per-line body of `lint()` (lines 302-350) is extracted into a pure `lintSource(relFile, content, contract)`; `lint()` becomes the file-reading loop over `uiSourceFiles()` plus a call per file. That extraction is what lets the hook run the same rules on a pending write with zero rule duplication. **Rewired, see `gate-runner`.** |
| `lib/design-preview.ts` | 671 | How you look at a ramp before trusting it. Kept because it exists and is how `init` becomes believable in ten seconds. |
| `lib/commands/design.ts` | 675 → ~760 | `init`, `verify`, `preview`, `show`. **Edited, not merely kept:** `init` must now also write the gate configuration — a mode, a port it can defend, and a route list it can defend (next section). |
| **`lib/commands/hook.ts`** | **66 → ~60** | **Moved out of the archive. Rewritten, not restored.** `decide()` drops the `enforcement-rules` import (path deny-list and Bash rules, both archived) and instead: for `Write`/`Edit`/`MultiEdit`, if the target path matches the contract's `uiSource` globs and is not the declared tokens file, run `lintSource` on the **pending content** and return a deny reason naming the rule, the line and the token to use instead. No contract on disk → return null (stay silent), because a hook that denies writes in a project with no contract is a hook people uninstall. This is the only shipped surface that enforces without the model's cooperation, and no vendor hook config can do it. |
| `lib/visual-gate.ts` | 628 → ~720 | Chromium driver, dev-server lifecycle, 320/375/768/1440 + 200% zoom. Gains the verdict `code` field, origin-learning from the dev server's stdout, the Playwright version warning, the environment stamp, and the `enforced` field in its verdict. |
| `lib/visual-fixtures.ts` | 516 | Seeded data, `storageState`, network mocks, frozen clock, baseline diffing (off unless configured). Documented as advanced. The gate's hardest-won asset and the reason it works on real apps rather than demos. |
| `lib/visual-runner.ts` | 42 → ~125 | The child process the gate executes. Also hosts the calibration harness, since it is the one file that already holds an open page. |
| `lib/axe-runner.ts` | 147 | Optional axe-core integration. |
| **`lib/detect-meta.ts`** | **new, ~70** | **Extracted from the frozen `lib/ui/detect.ts`.** `detectMeta` (lines 143-159) plus its `package.json` reader classifies the project as next / nuxt / sveltekit / astro / remix / vite / none. `init` needs it for the dev-server port, so it ships; the other ~225 lines of `detect.ts` (styling detection, component-dir detection, renderer selection) freeze with the factory. Splitting a file is cheaper than either shipping a frozen module or re-writing twenty lines. |
| **`lib/detect-routes.ts`** | **new, ~70** | **New code, costed, because `init` cannot otherwise write the one config value the gate's coverage depends on.** Uses the `glob` runtime dependency already in `package.json`. Spec in the next section. |
| **`lib/gate-runner.ts`** | 295 → ~180 | **Load-bearing and nearly archived by mistake.** `visual` is not a top-level command: it is a gate name inside `GATE_ORDER` (line 12), detected as native (line 113) and executed by `require.resolve('./visual-runner.js')` + `execFileSync` (line 146, dispatched line 208). The native dispatch, config detection and exit-code layer stay. **Trimmed out:** lint/typecheck/test/build script detection, the `./e2e-runner` import, the `e2e` entry. **Added:** `GATE_ORDER` becomes `['contract','visual']`; `contract` is a second native gate calling `evaluate()` from `design-contract` directly, replacing the archived `./plugin-gates` import; and the run result gains `enforced` plus per-gate `code` (next section). `tests/gate-runner.test.ts` is retargeted in the same commit. |
| **`lib/commands/gate.ts`** | 145 → ~140 | The only caller of the above (`bin/cli.ts:261`). Becomes the `check` verb; the `formatPluginGates` import goes with plugin-gates and is replaced by `formatFindings` from `design-contract`. **Behaviour change: fails closed on the gate that matters in the mode selected, not on gate count** (next section), with three exit codes rather than two. |
| **`bin/cli.ts`** | 350 → ~130 | Kept and edited, not restored later: 27 command `case` arms become 5 (`init`, `check`, `preview`, `show`, `hook`) plus `help`/`--help`/`-h` and version. |
| **`index.ts`** | 69 → ~35 | **The file that would have broken the deletion commit.** It is `package.json`'s `"main"` and `"types"`, it is inside `"include"` in both `tsconfig.json` and `tsconfig.build.json`, and it currently imports and re-exports **seventeen** modules on the ARCHIVE list (`neural-graph`, `graph-builder`, `task-bus`, `loop-engine`, `prompt-enforcer`, `file-conflict`, `git-isolation`, `cost-tracker`, `streaming-worker`, `security-scanner`, `plugin-gates`, `code-analyzer`, `prompt-engine`, `session-manager`, `work-package`, `ai-cli`, `terminal-spawn`) plus `detectGates/runGates/runAllGates/GATE_ORDER` from the `gate-runner` half being trimmed. Deleting those files without editing this one fails `npm run build` and `npm run typecheck` with ~17 TS2307s, which also blocks `prepublishOnly` and therefore the publish. **Rewritten to a small, aliased, tested surface** — exact list below, because the obvious list does not compile. |
| `lib/colors.ts`, `arg-utils.ts`, `fs-utils.ts`, `paths.ts`, `debug.ts`, `pkg-root.ts` | 755 | Shared utils every shipped file imports. `paths.ts` is trimmed of the archived subsystems' directories. |
| `RULES.md` | new, ~150 | **Generated** from both rule tables: 20 rendered rules from `design-audit.ts` and 9 static rules from `design-contract.ts`, each with severity, what it reads, threshold, and which of the three engine-dependence classes it falls in (layout-dependent, colour-model-dependent, neither). A test asserts the file and the tables agree, so the doc cannot drift. This replaces the standards prose. |

**Shipped source: 7,246 lines before the trims, ~7,010 after the trims and additions.**

#### The `index.ts` surface, written out, because the obvious version is a compile error

`lib/design-audit.ts:996-1012` exports `evaluate`, `summarize`, `formatFindings` and
`RULE_SEVERITY`. `lib/design-contract.ts:454-466` exports `evaluate`, `summarize`,
`formatFindings` and `RULE_SEVERITY` **as well**. Re-exporting both from one barrel is a
duplicate-export error (TS2308/TS2300) and would have failed Session 3's stated exit criterion
in the one session with nothing droppable. And this is not a trim: today's `index.ts` exports
nothing at all from the compiler, the audit table or the contract, so three quarters of the
surface below is **new code being written**, not old code being kept. (`detectGates` and
`runAllGates` are the exception; they are exported today.) Hence an explicit alias convention —
rendered things get `Rendered`, static things get `Contract` — and a test:

```ts
export { compile } from './lib/design-compiler';
export {
  evaluate as evaluateRendered,
  summarize as summarizeRendered,
  formatFindings as formatRenderedFindings,
  RULE_SEVERITY as RENDERED_RULE_SEVERITY,
  contrastRatio, oklchToRgb,
} from './lib/design-audit';
export {
  evaluate as evaluateContract,
  summarize as summarizeContract,
  formatFindings as formatContractFindings,
  RULE_SEVERITY as CONTRACT_RULE_SEVERITY,
  load as loadContract, validate as validateContract, lintSource,
} from './lib/design-contract';
export { detectGates, runAllGates, GATE_ORDER } from './lib/gate-runner';
```

`tests/public-api.test.ts` (new, ~40 lines) imports the built barrel, asserts every name above
is present and of the right type, and round-trips one real call —
`compile(seed) → evaluateRendered` on the emitted tokens — so the library surface is not merely
declared but exercised. Why keep a library surface at all: a token system you can call from a
Node script is how someone wires this into a bespoke pipeline without the CLI, and it is 35
lines.

### FREEZE — on the archive branch with a written revival condition

| Path | Lines | Revival condition |
|---|---|---|
| `lib/ui/contract.ts` 208, `detect.ts` **225 of 295** (the rest ships as `detect-meta.ts`), `registry.ts` 186, `spec.ts` 283, `test.ts` 306, `components/button.ts` 317, `components/dialog.ts` 434, `lib/commands/ui.ts` 325 | **2,284** | shadcn/ui owns "vendored component source" with dozens of components; two (button, dialog) with one React-only renderer is not a race. **But** the twelve-section contract emitter and the behaviour-test emitter are exactly what shadcn does not ship. Revive only as a generator that emits contracts and tests for components the user already has, and only if gate users ask. The two component definitions freeze *with* the generator, not deleted, because the revival condition is unexecutable without them. |
| `lib/e2e-runner.ts` 689, `lib/e2e-auth.ts` 302, `lib/commands/e2e.ts` 347 | **1,338** | Keyboard operability and focus restoration are genuinely unservable by a screenshot. It also costs money per run, which is the worst possible first impression for a tool with no users. Revive when the gate has users asking to automate the keyboard contract. The `e2e` devDependency is removed with it. |

**Frozen: 3,622 lines of source** (2,284 + 1,338), plus 1,185 lines of their tests
(`ui-factory` 514, `e2e-runner` 449, `e2e-auth` 222). So roughly **2,280 of the ~4,000
"design" lines are frozen, not shipped** — the component factory is not part of the cut I am
recommending.

### ARCHIVE — tag `v2.5.1-archive`, branch `archive/full-framework`, deleted from `main`

All 51 remaining source files, by real path, because the restore command has to copy-paste:

```
lib/task-bus.ts  lib/work-package.ts  lib/streaming-worker.ts  lib/terminal-spawn.ts
lib/loop-engine.ts  lib/prompt-engine.ts  lib/prompt-enforcer.ts  lib/prompt-utils.ts
lib/decision-engine.ts  lib/neural-graph.ts  lib/graph-builder.ts  lib/code-analyzer.ts
lib/security-scanner.ts  lib/enforcement-rules.ts  lib/plugin-gates.ts
lib/native-configs.ts  lib/config-assets.ts  lib/detect-tool.ts  lib/resolve-package.ts
lib/cost-tracker.ts  lib/token-budget.ts  lib/session-manager.ts  lib/logger.ts
lib/llm-adapters.ts  lib/ai-cli.ts  lib/git-isolation.ts  lib/file-conflict.ts
lib/validator.ts
lib/commands/{swarm,worker,task,loop,agent,graph,scan,cost,telemetry,analytics,
              session,llm,add,config,list,status,doctor,gates,init,tokens,upgrade,update}.ts
bin/postinstall.ts
```

**Archived: 11,794 lines of source, 4,313 lines of tests.**
**Reconciliation: 7,246 SHIP + 3,622 FREEZE + 11,794 ARCHIVE = 22,662 = every source file.**
**Tests: 3,487 SHIP + 1,185 FREEZE + 4,313 ARCHIVE = 8,985.** (`tests/hook.test.ts`, 28 lines,
moves into the shipped suite and is rewritten against the new `decide()`; `enforcement-rules.test.ts`
goes to the archive with its subject.)

Five of those deserve a sentence. The **pre-flight JSON declaration** plus the
`git diff --name-only` scope check is the one piece of Layer B that is almost real — the
post-task half reads actual file state — but it checks a diff against the model's own
declaration of intent, which is a self-report with extra steps, and it cannot ship inside a
three-job package. The **knowledge graph marketed as "Neural Graph"** is a token-to-nodeId
inverted index with BFS and keyword scoring and no embeddings; archiving it is not only a
scope decision, because that label is the highest-risk line in the repo — the first external
engineer who reads the code after reading the README stops trusting the contrast numbers too.
If you ever keep it, rename it the same day. **`lib/enforcement-rules.ts` is archived while
`commands/hook.ts` ships**, which is the whole point of the hook disposition: the PreToolUse
plumbing is kept, the path/Bash deny-list it currently calls is not, because *that* half is
what a vendor's own hook config already expresses. **`lib/plugin-gates.ts` is archived but one of
its six rules is not**: the `design-contract` registration at lines 47-58 is the only runtime
consumer of `design-contract.ts` anywhere in the repo, so its `evaluate()` call is ported into
`gate-runner` as a native gate rather than lost — without that port, 465 shipped lines are
unreachable and `init`'s `docs/design-contract.json` is written and never read. Its comment at
lines 51-53 ("silent when the project has no contract") is the behaviour the next section has
to defuse, not inherit. **`bin/postinstall.ts` is 26 lines** and its `package.json` hook is
`existsSync`-guarded, so deleting it breaks no install — but the `"postinstall"` script entry
is removed in the same commit, because a guarded no-op is still a line someone has to
understand.

### The template directory — all 27 files, because `"files"` ships the whole thing

`package.json` has `"files": ["dist/", "template/", "CHANGELOG.md", "README.md", "LICENSE"]`,
so every file under `template/` is in the published tarball. Leaving any of it unassigned
means `tokengate@1.0.0` ships an `AGENTS.md` whose line 9 says *"Run `yuva agent
orchestrate`"* and whose lines 68-74 say *"For ANY multi-step task … you MUST use the swarm
flow … `yuva swarm spawn` … `yuva swarm start`"* — commands that no longer exist, under a
binary name that no longer exists. That is the first thing a new user's AI would read.

| Template path | Lines | Outcome |
|---|---|---|
| `.yuva/templates/tokens.css` | 471 | **SHIP.** The compiler's reference output; `tests/tokens-consistency.test.ts` asserts it matches. |
| `.yuva/templates/design-contract.json` | 134 | **SHIP**, with its `$comment` block rewritten — it currently cites `.yuva/standards/componentcontracts.md` and `designsystem.md`, both archived, and names "the design-contract plugin gate", now the native `contract` gate. |
| `.yuva/config.json` | 8 | **SHIP, replaced — not "edited".** See below; every current key is dead after the cut. |
| `.yuva/templates/component-contract.md` | 126 | **FREEZE** with the component factory it templates. |
| `.yuva/templates/e2e.config.ts`, `e2e-starter.e2e.ts` | 129 | **FREEZE** with the e2e runner they scaffold. |
| `AGENTS.md`, `.yuva/agents.md` | 192 | **ARCHIVE.** These *are* the positioning being written off. |
| `.yuva/prompts/*` (16 files) | ~1,400 | **ARCHIVE.** The agent chain. |
| `.yuva/standards/designsystem.md`, `componentcontracts.md`, `frontendstandards.md` | 1,967 | **ARCHIVE** as prose; see below for what ships instead. |

**The config template is replaced, and a test stops it rotting again.** The shipped file is
eight lines of `{ "llm": "claude", "theme": "default", "telemetry": false, "autoUpdate": true,
"sessionPersistence": true, "verbose": false }`, and after the cut **every one of those six
keys is dead**: `llm` is read by `lib/commands/llm.ts:69-89` and `status.ts:123` (archived) and
`e2e-auth.ts:147` (frozen); `telemetry` by `commands/telemetry.ts:41-71` (archived);
`autoUpdate` and `sessionPersistence` by `commands/config.ts:9-10`, `commands/init.ts:142` and
`commands/upgrade.ts:137` (all archived); `theme` and `verbose` by nothing shipped. Shipping
them offers a user an LLM selector, telemetry and auto-update that no surviving line reads, and
`tests/docs-references.test.ts` provably cannot catch it — it resolves file and command
references **in markdown**. So: the template becomes the `mode` key plus the `visual` block and
nothing else, and a new **dead-key test** asserts that every top-level key in the shipped
template config appears in the shipped source tree. That test is the generalisation, and it is
why this cannot come back in six months when someone adds a key for a feature that later moves.

Two further mechanical consequences:

1. **`"files"` narrows** from `template/` to `template/.yuva/config.json` and
   `template/.yuva/templates/{tokens.css,design-contract.json}`. Shipping a directory and
   assuming its contents is how the stale `AGENTS.md` would have reached the registry.
2. **`tests/docs-references.test.ts` (234 lines) moves into the shipped suite, not the
   archive.** It walks every markdown file under `template/` asserting that every file and
   command reference resolves — four bugs of exactly this shape already shipped during the
   design-system work, which is why it exists. Deleting the prompts and standards out from
   under the surviving docs is precisely what it catches. Its `GATE_ORDER` import is
   retargeted to `['contract','visual']`, and it is extended to cover `$comment` references
   inside shipped JSON, which it does not currently read.

### Archiving the standards, and what ships instead

`designsystem.md` (687 lines), `componentcontracts.md` (795) and `frontendstandards.md` (485)
cannot ship as "the rule reference", because the shipped package enforces a small fraction of
them and this same plan freezes the components that enforced the rest.
`componentcontracts.md` specifies twelve-section contracts, tiers, closed variant sets and
versioning — that emitter is frozen. Its keyboard and focus-restoration half needs the e2e
runner — also frozen. `designsystem.md` mandates a product brief before a visual brief, which
nothing in the shipped package can check. Shipping them would assert rules the shipped code
cannot enforce, which is exactly the category this plan deletes rather than softens.

So all three are archived as prose, and two things ship in their place:

1. **`RULES.md`, generated** from both rule tables with a drift test, as above.
2. **`WHY.md`, ~2 pages, hand-written**, carrying only the paragraphs that back a shipped
   rule: the OKLCH-exceeds-sRGB / clipping-changes-luminance argument (backs the compiler, and
   cites the Session-1 calibration deviation rather than asserting the model), the
   type-scale and grey-discipline rationale (backs `type-scale-sprawl`, `grey-sprawl`), the
   focus-indicator and reduced-motion rationale (backs `focus-suppressed`,
   `no-reduced-motion`), the token-tier argument (backs `primitive-token`,
   `undeclared-token`, and the hook's deny reasons), the WCAG 2.2 AA target table (backs
   `low-contrast`), **and the sub-AA exemption table** (below) — which has to be a shipped
   document, because it is the difference between a bug report and a misunderstanding.

---

## The product hole this plan has to fix before it ships anything

This is the most important code work in the week and it is not a cleanup. **Today, the
visual gate only exists when it is configured, nothing the cut keeps can configure it, the
obvious "fail closed" fix guards the wrong condition, and the browser-free half of the product
has no way to pass.** Six defects, each with its fix.

### Defect 1 — nothing writes the gate's configuration

- `lib/visual-gate.ts:129-132` reads `.yuva/config.json` and returns `null` unless a `visual`
  block is present; `isConfigured()` (line 161) decides whether `visual` enters `detectGates`
  at all.
- With lint/typecheck/test/build detection trimmed out, `detectGates` returns `[]` on a
  project with no `visual` block.
- `lib/commands/design.ts` writes `tokens.css`, a record, and `docs/design-contract.json`
  (lines 331, 340, 408). It touches `P.designContractFile` and **never** `P.configFile`. The
  only commands that write `P.configFile` are `init.ts` and `config.ts`, both archived.

**Fix: `init` writes the config** — a `mode`, and when the mode is `render`, the `visual` block
with routes, viewports and a URL — printing the file it wrote, the mode it chose, the port it
guessed and every route it found with the file that produced it. A guessed route list is the
thing a user must correct, so it is printed rather than buried. The shipped
`template/.yuva/config.json` carries the same shape so a user who copies the template lands in
the same place.

### Defect 2 — `init` cannot produce a URL, and the fallback is Vite's port

`detectStartCommand` (`visual-gate.ts:119-125`) returns a *command string* — `npm run dev` /
`start` / `serve` / `preview` — and nothing else. No host, no port. There is no port detection
anywhere in the 22,662 lines, and the only URL available is `DEFAULT_URL =
'http://localhost:5173'` (line 59), which is Vite's. A Next.js app — a stack
`lib/commands/design.ts:268` already special-cases — serves on 3000, so `init` would write
5173, `check` would poll it for `READY_TIMEOUT_MS = 90_000` (line 60), time out, and under the
fail-closed change exit non-zero. The advertised workflow would red-fail for 90 seconds on one
of the two commonest React stacks.

**Fix, in two layers, because a guess alone is not good enough:**

1. **`init` guesses from framework evidence,** using the `detectMeta` helper now shipped as
   `lib/detect-meta.ts`: next 3000, nuxt 3000, remix 3000, sveltekit 5173, vite 5173, astro
   4321, otherwise 5173 — and it prints the guess with the evidence that produced it
   (`build next: next@15.x in package.json`), so a wrong guess is visibly a guess.
2. **`check` learns the real origin from the dev server,** which costs almost nothing because
   `startServer` **already captures** the child's stdout and stderr into `logs`
   (`visual-gate.ts:224-245`) and today only prints them on failure. While polling, scan the
   captured text for the first `https?://(localhost|127\.0\.0\.1|\[::1\]):\d+`; if one appears
   and differs from the configured origin, switch to it, keep the configured path, say so on
   one line, and carry on. Every dev server in that table announces its URL. A 90-second
   timeout becomes a two-second correction, and `init`'s guess stops being load-bearing.
   `readyTimeoutMs` also drops to 45 s when an announced origin was found and probed, because
   at that point waiting longer is waiting for a different bug.

### Defect 3 — `init` cannot produce a route list either, and the silent fallback is one route

This is the defect that most directly limits the product's value, because coverage is what
every finding depends on. There is no route detection anywhere in the tree: a `grep` over `lib/`
finds only `code-analyzer.ts`'s `detectAPIRoutes`, which finds *server API handlers* and is on
the ARCHIVE list regardless. And `resolveConfig` silently falls back to `routes: ['/']`
(`visual-gate.ts:141`), so a gate that audits one page of a twelve-page app reports "passed" —
precisely the failure `visual-gate.ts:152-153` already warns about in its own comment ("a
screenshot of an empty shell passes").

**Fix: `lib/detect-routes.ts`, ~70 lines, specified rather than left to invention.** It uses
`globSync` from the `glob` dependency already in `package.json` (the contract lint uses it
today), so there is no new dependency and no new technique:

| Detected build | Glob | Route from path |
|---|---|---|
| next (app router) | `{src/,}app/**/page.{js,jsx,ts,tsx}` | strip `app/`, strip `/page.*` |
| next (pages router) | `{src/,}pages/**/*.{js,jsx,ts,tsx}` | strip `pages/`, strip extension, `index`→`/` |
| sveltekit | `src/routes/**/+page.svelte` | strip `src/routes/`, strip `/+page.svelte` |
| astro / vite / remix | `src/pages/**/*.{astro,vue,jsx,tsx}` ∪ `app/routes/**/*.{jsx,tsx}` | strip prefix, strip extension |

Then four unconditional filters, each with a reason: drop any segment containing `[`, `]`, `:`,
`(`, `)` or a leading `_` (dynamic, grouped or private routes need data or do not exist as
URLs); drop `api/`; de-duplicate; **cap at 12, sorted shortest-first**, because the gate renders
4 viewports × 2 zoom levels per route and an 80-route app would turn `check` into a ten-minute
job on its first run. `init` prints each kept route beside the file it came from, prints the
count it dropped and why, and — when the result is a bare `['/']` — prints a **warning**:
"found 1 route; the gate will audit one page. Add routes to `.yuva/config.json` → `visual.routes`."
`check` prints "auditing N routes" in its summary and in the JSON artifact, so a one-route audit
is never silent again. Dynamic routes staying out is a stated limitation in `RULES.md`, not a
pretence: a route like `/orders/[id]` needs a fixture id, which is what `visual-fixtures.ts`
is for, and asking the user for one is more honest than guessing one.

(The Session-5 PR campaign below runs against *deployed* sites, where there is no filesystem to
enumerate — those route lists are taken from the site's own navigation by hand, three minutes
per site. The enumerator is for the repo you own.)

### Defect 4 — "fail closed" guarded gate *count*, which is not the condition that matters

The natural fix — exit 1 when `detectGates` returns `[]` (`lib/commands/gate.ts:84-90`) — does
not close the hole, and with a `contract` gate added it may be dead code. Both branches fail:

- If `contract` is detected unconditionally, `detectGates` never returns `[]`, so bare
  `tokengate check` in an empty directory exits **0** with "contract: passed, 0 findings" —
  `evaluate()` is deliberately silent with no contract (`plugin-gates.ts:51-53`).
- If `contract` is gated on `docs/design-contract.json` existing, the defect survives in a
  worse form: run `tokengate init` (which writes that file), then set `"visual": false` —
  honoured at `visual-gate.ts:129-131` — or `"gates": {"visual": false}` — honoured at
  `gate-runner.ts:78`. Gates are `['contract']`, zero findings, **exit 0**, green badge, and
  no page was ever rendered.

**Fix: both gates get a verdict `code`, both get a fail-closed predicate, and `check` exits on
`enforced` for the mode it is in.** Specifically:

- Every gate verdict gains a machine-readable `code`, absent on a real verdict and set
  otherwise: `not-configured`, `no-browser`, `server-timeout`, `seed-failed`, `opted-out`,
  `no-contract`, `no-ui-source`.
- **`enforced` is `status ∈ {passed, failed}` AND `code` absent** — for the gate the selected
  mode makes authoritative. Not `status` alone; see Defect 5 for why that distinction is not
  cosmetic.
- **The contract gate's own fail-closed predicate**, which the browser-free mode needs and
  today's code does not have: a real contract verdict requires `load()` to return something
  other than `absent`, `validate()` to pass, and `uiSourceFiles()` to match **≥1 file**. All
  three are checkable in today's code — `load()` already reports `absent`, `uiSourceFiles()`
  already returns `[]` when the globs match nothing (`design-contract.ts:244-266`), and
  `lint()` already early-returns on that. Each failure sets `code` (`no-contract`,
  `no-ui-source`) and exits 1 with the fix to apply. This is what makes a contract-only run
  able to fail closed, and therefore what makes falsifier 3's second branch executable.

### Defect 5 — a missing browser is `status: 'failed'` today, so the obvious predicate stamps an empty run "enforced"

This one would have shipped a bug exactly as bad as the hole it was meant to close.
`runVisualGate` returns `{ status: 'failed', output: 'The visual gate is configured but
Playwright is not installed. …' }` when `resolvePlaywright` returns null
(`lib/visual-gate.ts:551-562`). It is literally `failed`, not `skipped`. So a predicate of
"passed or failed ⇒ enforced" marks a run in which **no page was ever opened** as enforced and
exits 1 with what reads as "your design failed" — on every GitHub-hosted runner without a
browser, and in this plan's own release-verification container. `status` alone cannot tell the
two apart; the only difference today is prose inside `output`.

Hence the `code` field above, and hence this exit table:

| Situation | Code | Exit | Output |
|---|---|---|---|
| mode `render`: visual gate ran, no error findings | — | 0 | summary, route count, environment stamp |
| mode `render`: visual gate ran, error findings | — | 1 | the findings |
| mode `contract-only`: contract loaded, ≥1 file linted, no error findings | — | 0 | summary, file count, `ENFORCED: contract` |
| mode `contract-only`: error findings | — | 1 | the findings |
| No config at all | `not-configured` | 1 | the block to paste, and `tokengate init` as the one-line fix |
| `"visual": false` or `"gates": {"visual": false}` in mode `render` | `opted-out` | 1 | "the visual gate is this mode's job; run `--contract-only` if you meant that, or `--allow-unenforced` if you mean it" — the config opt-out is **ignored with a warning** |
| No contract, or contract matches no UI source, in mode `contract-only` | `no-contract` / `no-ui-source` | 1 | what to add to `docs/design-contract.json` |
| Playwright or Chromium missing | `no-browser` | **2** | the two install commands, **and** a line saying `--contract-only` needs no browser |
| Dev server never became ready | `server-timeout` | **2** | the origin it polled, the origin the server announced if any, and the captured server log |

Four things about that table are deliberate. **The opt-out moves from config to a CLI flag**
(`--allow-unenforced`, which exits 0 and prints `ENFORCED: NO` in the summary and the JSON):
a config key is how a gate gets quietly disabled in a commit nobody reads, whereas a flag is
in the workflow file where a reviewer sees it. **Exit 2 is separated from exit 1** because an
environment error is not a design failure, and a red X that reads as "your design failed" when
the real cause is a missing Chromium is the fastest way to lose the one user who tried it.
**`--allow-unenforced` never converts an exit 2** — it only converts "enforcement was switched
off" into 0; a missing browser or a dead dev server stays 2, because suppressing an environment
error is how a permanently broken gate goes unnoticed for a month. And
`lib/visual-gate.ts:561`'s current line *'Or disable the gate with "visual": false'* is rewritten
in the same commit, since that is now an instruction to use an opt-out the tool ignores.

### Defect 6 — the browser-free half had no way to pass at all

The product has a mode that provably needs no browser — `grep -c playwright
lib/design-compiler.ts lib/design-audit.ts` returns 0 and 0, and `design-contract.ts` and
`commands/hook.ts` never open one — and before this fix there was no input on which `check`
exited 0 without a rendered verdict. The user who wants exactly that half (compile the tokens,
lint the UI source against them with the 7 blocking static rules, deny violating writes at the
hook) could not get a green CI run. The concrete case is not exotic, it is the *likeliest* early
adopter for a token compiler: **a component-library or design-system repo with no app to boot.**
`detectStartCommand` returns null, there is no URL to poll, the visual gate cannot produce a
verdict, and `check` would have exited 1 or 2 forever.

**Fix: `contract-only` is a first-class mode, not a flag-shaped apology.**

- `init` writes `"mode": "contract-only"` when `detectStartCommand` returns null **and**
  `detectMeta` finds no app framework — and prints the evidence for that choice
  (`no dev/start/serve/preview script and no app framework detected → mode: contract-only`),
  because a silently downgraded mode is the same class of defect as a silently skipped gate.
- `tokengate check --contract-only` forces it; `--render` forces the other way. The flag beats
  the config key, and the chosen mode is printed on the first line of every run.
- In that mode the contract gate is authoritative, `enforced` is computed from its predicate,
  and `ENFORCED: contract (7 blocking rules, 34 files)` appears in the summary and the JSON —
  so a reader can see exactly what was and was not checked. The absence of the rendered rules
  is stated in the output, not inferred from its silence.

**Seven tests ship with these fixes, all assertions about the product's only workflows:** `init`
then `check` on a Next.js fixture performs a real, non-skipped render of more than one route
(the fixture is Next specifically, because a Vite fixture would have passed while the port bug
was live); `init` then `check` on a component-library fixture with no dev script chooses
`contract-only` and exits 0 having linted ≥1 file; `check` on a bare directory exits 1 with
`not-configured`; `check` with `"visual": false` exits 1 with `opted-out` and warns; `check`
with no Playwright resolvable exits **2** with `no-browser` and `enforced: false`; `check
--contract-only` with a contract whose globs match nothing exits 1 with `no-ui-source`; and the
hook denies a pending `Write` containing `#3b82f6` into a declared UI file while staying silent
in a project with no contract.

### Defect 7 — the frozen `e2e` references

`gate-runner.ts` imports `./e2e-runner` at module top level (line 8) and `isE2EGateEnabled`
calls into it (line 113-120). Both go in the same commit as the `GATE_ORDER` reduction, or the
deletion commit will not typecheck.

---

## The sunk cost, honestly

18,000 working, tested lines are a real asset and pretending otherwise would be dishonest. So
here is the part usually left out: **a well-tested unused subsystem costs more to keep than an
untested one.** 1,000 tests across 51 files is the reason the archived code is expensive, not
the reason it is cheap. Every Node major, every Playwright bump, every TypeScript release makes
some of those tests fail, and you then spend a Saturday fixing tests for a swarm nobody has
ever run. The 4,313 archived test lines are a liability denominated in your weekends. Your
1-commit August is what that already looks like from the outside.

What is genuinely preserved: the code, the tests, and the reasoning in the comments — which you
say explain *why*. That is the actual asset and `git` keeps it free forever on a tag. What is
genuinely lost: nothing, unless the branch is deleted. What is genuinely written off: seven
months of *positioning* — the README, `AGENTS.md`, the agent chain's argument, "swarm mode is
the default." That is a few thousand words, not 18,000 lines, and Claude Code's release notes
were writing it off whether you acted or not.

### What restoring actually costs — the honest version

Restoring a subsystem is **not** one command, and any plan that says so is selling you the cut
on a false escape hatch. `git checkout archive/full-framework -- lib/swarm` fails outright:
there is no `lib/swarm`. And even with the real paths it will not compile, because
`lib/commands/swarm.ts:4`, `lib/work-package.ts:4`, `lib/prompt-engine.ts:5` and
`lib/loop-engine.ts:4` all import `detectGates` from `../gate-runner`, whose generic half is
being trimmed — and `git checkout <branch> -- <path>` cannot re-add a deleted `case` arm to a
`bin/cli.ts` that `main` still owns, nor a deleted `export` to `index.ts`.

The real procedure, five steps:

1. `git checkout archive/full-framework -- <paths from the ARCHIVE block>`
2. Re-add the `case` arms to `bin/cli.ts` by hand (three lines each).
3. Re-add the matching re-exports to `index.ts` if the restored modules are wanted as a
   library surface — with the alias convention above, since the collisions are now documented.
4. Restore whatever `gate-runner` surface the restored modules import, or stub `detectGates`
   for them — one small shim, since only `detectGates`, `runGates` and `runAllGates` cross
   that boundary.
5. `git checkout archive/full-framework -- tests/<matching tests>`, then `tsc` and the suite
   until green.

Session 1 **measures** this inside a 90-minute box rather than asserting it. The reversibility
argument does not need "one command"; it needs "a few hours, with the tests coming back too."
This is also the procedure the hook disposition is designed to avoid using: a component you
plan to rebuild within days should never be deleted, which is why `commands/hook.ts` is in SHIP.

---

## The name, the README, and the 25 installs a day

- **New package: `tokengate@1.0.0`**, binary `tokengate`. Not 2.6.0 — different contract,
  different surface, fresh semver, with the CHANGELOG's first entry linking back to
  `yuva-ai@2.5.1` and the archive tag. Check availability first (see Assumptions).
- **Same repo, renamed.** You keep 88 commits, the tags, the CI matrix and the URL redirect.
  One maintainer gets one release pipeline.
- **`yuva-ai` is never published again.** This is a change from the obvious plan, and the
  reason is concrete: a "harmless pointer release" as `2.6.0` would be a feature-removal
  release under a range every semver consumer treats as safe. The failure case is not
  cosmetic. `yuva hook pretooluse` is real enforcement — the harness blocks the write before
  the model acts. A `settings.json` with that hook wired on `^2.5.1` would pick up 2.6.0, and
  the hook process would print a README pointer to stdout instead of `permissionDecision:
  deny`. The harness gets unparseable output, the deny silently stops happening, and protected
  directories become writable with nobody seeing an error. That is the worst available failure
  mode, introduced by a release I would have called non-breaking. **Note that the hook's
  *rules* change in `tokengate` too** — path deny-list out, contract rules in — which is a
  second, independent reason this is a new package under a new name rather than a version bump:
  the same verb now denies different writes. So: **freeze at 2.5.1 and run
  `npm deprecate yuva-ai "renamed to tokengate — see <url>"`**. Deprecation prints the pointer
  on every future install, breaks nothing, and keeps the name so nobody squats it. Do not
  unpublish.
- **The publish mechanics, since one repo now ships one package:** `package.json` `name`
  becomes `tokengate`, `version` becomes `1.0.0`, `bin` goes from `{"yuva-ai": …, "yuva": …}`
  to `{"tokengate": "dist/bin/cli.js"}`, `"files"` narrows to the three template paths above,
  the `"postinstall"` script entry is deleted, and the `e2e` devDependency goes with the frozen
  runner. `glob` and `picocolors` stay as runtime dependencies (the route enumerator and the
  contract lint both need `glob`); `execa` goes with the archived subsystems if nothing shipped
  imports it, which Session 3 checks with a single `grep` before removing it. `"main"` and
  `"types"` stay pointed at the rewritten `index.ts`. One `npm publish`. The `yuva-ai` 2.5.1
  tarball stays on the registry untouched; the deprecation is a registry metadata call, not a
  publish, so there is no second pipeline and no version juggling.
- **The install base question answers itself.** 467 of 715 downloads landed on your own release
  days and nobody has opened an issue in seven months. There is no base to migrate. The rename
  costs seven months of reputation measurable at one star, and buys a name that states the job
  — for a product whose discovery is someone looking for the problem.
- **README, in this shape:** *"Compile a provably-accessible design token system from one seed,
  then block the writes and fail the builds that violate it."* Then the number and the measured
  engine deviation from Session 1, then the hue-collision example, then the two modes and their
  exit codes, then the sub-AA exemption table, then the engine-dependence tiering, then the
  support matrix. No "orchestrator", no "framework", no sixteen agents.

---

## The first week

**Budget stated rather than implied: 17-21 hours across five sessions.** Calling them "days"
hid the real risk, which is that a part-time maintainer with one commit in August gets
interrupted mid-session. So three structural rules:

**Rule 1 — anything that can change the recommendation runs BEFORE anything irreversible.**
That puts the Chromium calibration measurement in Session 1, ahead of even the archive tag
being useful. It is the only check in this plan whose failure retracts the README's central
sentence, and it needs nothing that the deletion touches: `visual-runner.ts` already holds an
open page, `compile()` and `oklchToRgb` are already exported. Measuring it after Session 3
would have been this plan breaking its own ordering principle on the one decision where the
principle actually carries strategic risk.

**Rule 2 — the enforcement fixes land BEFORE the deletion.** The product-hole fixes touch only
SHIP files (`commands/design.ts`, `design-contract.ts`, `visual-gate.ts`, `gate-runner.ts`,
`commands/gate.ts`) and are independent of the cut; the deletion is what makes the tree
temporarily uncompilable. Doing the fixes first means **`main` is never in the state where the
enforcement verb silently passes** — the worst state this product can occupy — no matter when
you stop. Sessions 1 and 2 are each a complete, shippable improvement to `yuva-ai` as it stands,
so an abandoned plan leaves the repo better rather than half-cut.

**Rule 3 — every session has a droppable tail,** named below. If a session runs out of time you
drop its tail, not its head, and you never stop inside session 3.

**Session 1 (~4 h) — measure the claim, then preserve.**
1. **Calibration measurement first (~2 h), as a go/no-go.** ~80 lines in `visual-runner.ts`
   plus a spec: for three seeds (high-chroma accent at the gamut boundary, near-neutral, a
   blue-violet hue near the sRGB cusp), render every emitted token, read the engine's own 8-bit
   sRGB back through `getImageData`, sample one screenshot swatch per hue family as the
   tie-break, and record the maximum channel deviation and maximum ratio deviation in
   `docs/CALIBRATION.md`. **Thresholds: ≤1/255 per channel, ≤0.05 per ratio.** If either is
   exceeded, **the week stops here**: the compiler must gamut-map the way the engine does, that
   becomes the work, and the README claim is "solved against a measured sRGB model" until it is
   fixed. Nothing in sessions 2-5 is worth doing if the central number is wrong, and nothing
   has been deleted at the point you find out.
2. **Preserve (~30 min).** Tag `v2.5.1-archive`, push branch `archive/full-framework`, verify
   both on the remote.
3. **Restore rehearsal (90-minute box).** On a throwaway branch, run the five steps above for
   the swarm/bus set, get `tsc` and its tests green, write the wall-clock result into
   `docs/RESTORE.md`, throw the branch away. If the box expires, `RESTORE.md` records "restore
   of the swarm set: not green within 90 minutes, reached <step>" — a worse number but still a
   measured one, and the cut is still right because the alternative is maintaining it.
*Droppable tail:* the rehearsal's second subsystem. **Not droppable:** the calibration
measurement and the tag. Nothing later may start without both.

**Session 2 (~5 h) — fix the product hole on the intact tree, in four commits.**
(a) `lintSource` extracted from `design-contract.lint()`, plus the contract gate's fail-closed
predicate (`no-contract` / `no-ui-source`) — this one first, because the gate, the hook and the
contract-only mode all consume it;
(b) `init` writes the config: mode selection with printed evidence, the framework→port guess
from the new `lib/detect-meta.ts`, and the route enumeration from the new
`lib/detect-routes.ts` with its printed per-route provenance and its one-route warning;
(c) `startServer` learns the announced origin from the stdout it already captures;
(d) verdict `code` on both gates, `enforced` per mode, the nine-row exit table, `--contract-only`
/ `--render` / `--allow-unenforced`, both config opt-outs ignored with a warning, and the stale
`'"visual": false'` hint rewritten.
Plus the seven workflow tests. Exit criterion: all seven green on the two committed fixtures.
*Droppable tail:* the 45-second timeout reduction and the route cap's shortest-first sort.
Nothing else.

**Session 3 (~4 h) — delete, in two commits, and do not stop between them.**
1. **Mechanical deletion.** The 51 ARCHIVE source paths, their 4,313 lines of tests, the frozen
   paths, the archived template files, and the dependencies only they used (confirmed by `grep`,
   not by assumption). This commit *will not* typecheck and that is expected.
2. **The refactor that makes it compile.** `index.ts` rewritten to the aliased surface above;
   `bin/cli.ts` down to 5 command cases; `gate-runner.ts` stripped of script detection and the
   `./e2e-runner` import, with `plugin-gates` swapped for the native `contract` gate and
   `GATE_ORDER` reduced to `['contract','visual']`; `commands/gate.ts` moved from
   `formatPluginGates` to `formatFindings`; `commands/hook.ts` repointed from
   `enforcement-rules` to `lintSource`; `tests/hook.test.ts` rewritten against the new
   `decide()`; `detectMeta` extracted out of `lib/ui/detect.ts`; `paths.ts` stripped of archived
   directories; `package.json` `"files"` narrowed, `"postinstall"` and the `e2e` dependency
   removed; the shipped template JSON `$comment` blocks rewritten;
   `template/.yuva/config.json` replaced; `tests/gate-runner.test.ts` and
   `tests/docs-references.test.ts` retargeted; the dead-key test and `tests/public-api.test.ts`
   added. **Exit criteria in the commit message:** `npm run typecheck`, `npm run build` and
   `npm test` all clean, `lib/` + `bin/` + `index.ts` at roughly 7,010 lines, `tests/` at
   roughly 3,487. The test count falling from 1,000 is the deliverable, not a regression.
   *Nothing in this session is droppable* — it is the one place the tree is briefly broken,
   which is why it is a single two-commit session and why session 2 already de-risked it.

**Session 4 (~4 h) — make every remaining claim reproducible, and ship the hook.** The
emitted-CSS parse test (the non-circular emitter check). Then the hook rewrite finished and
tested: deny a pending `Write` containing a hex literal into a declared UI file, name the rule
and the semantic token to use, stay silent with no contract on disk. Then generate `RULES.md`
from both rule tables with the drift test, and write `WHY.md` including the sub-AA exemption
table and the Session-1 calibration figure. Then the Playwright version warning and the
environment stamp. For each sentence in the new README, name the command that prints the number
and run it against the fixture apps committed in the repo. Any claim with no command behind it
is deleted, not softened. *Droppable tail:* the environment stamp's rule-table hash, and
`RULES.md`'s third column.

**Session 5 (~4 h) — publish, verify, then list the Action, in that order.** The Action's only
code path is `npx tokengate check`, which 404s against the registry until the package exists.

1. **`npm publish tokengate@1.0.0`.** Then the repo rename, then `npm deprecate yuva-ai`.
2. **Verify from the registry, not the working tree,** in a clean container, in two parts
   because they have different prerequisites. **(a)** `npx tokengate@1.0.0 init`,
   `npx tokengate@1.0.0 preview`, `npx tokengate@1.0.0 check --contract-only` and
   `npx tokengate@1.0.0 hook pretooluse` with **no Playwright installed** — all four provably
   need no browser, so this half isolates packaging defects: a missing template path, a `bin`
   typo, a `dist` file left out of `"files"`. It also asserts that bare `check` exits **2** with
   `no-browser` and prints both the install commands and the `--contract-only` line, which is
   the behaviour every new user hits first. **(b)** `npm i -D playwright@<pinned> && npx
   playwright install --with-deps chromium`, then `npx tokengate@1.0.0 check` against the
   example repo. Without the split, a missing browser and a missing file look identical.
3. **`action.yml` — a composite Action, and its Marketplace listing.** It is **not** thirty
   lines wrapping `npx tokengate check`: `playwright` is a devDependency of this package and
   consumer installs do not install devDependencies, while `resolvePlaywright` searches only
   `[targetDir, __dirname]` (`visual-gate.ts:163-172`). So the Action is four steps —
   `actions/setup-node`, `actions/cache` on `~/.cache/ms-playwright` keyed by the pinned
   version, `npm i -D playwright@<TESTED_PLAYWRIGHT> && npx playwright install --with-deps
   chromium`, then `npx tokengate check` — with a `mode: contract-only` input that **skips the
   two browser steps entirely**, which is the whole point of having a browser-free mode in a CI
   product. The Action is where the engine gets pinned even though the package does not depend
   on it, which is also what makes its verdicts comparable between repos. Documented
   alternative, deliberately not chosen: a container action on
   `mcr.microsoft.com/playwright:v<pinned>-jammy` removes the install step entirely and pins
   the engine harder, but only runs on Linux runners; it is in the README as the option for
   anyone who wants a locked engine. CI enforcement is shopped for in the Actions Marketplace,
   not in npm search, which is why this is still week one.

**Where the artifact goes — because an artifact nobody sees is a diary entry.** In the days
after the week: build one public example repo with a generic-blue page and a pull request on it
where `tokengate check` fails with computed contrast ratios, a `colour-literal` finding and a
320px overflow, then passes after `tokengate init` — one artifact doing three jobs (the proof,
the README demo, the Action's own integration test). Then run `tokengate check` against the
deployed docs or demo sites of five to eight small-to-mid open-source projects with real UIs
(route lists taken from each site's own navigation, since there is no filesystem to enumerate).
Where it produces an **error**-severity finding (`low-contrast`, `focus-suppressed`,
`missing-accessible-name`, `heading-order`, `zoom-clipping`), open a pull request that fixes
that one finding, with the computed numbers in the body and a single line naming the tool. Not
an issue asking them to adopt it; a patch fixing a real accessibility defect in their product.
That is a direction to take to users: the tool arrives attached to something they wanted
anyway, and a merged PR is a referral path that costs nothing.

---

## What should make you reverse this

Dated, with thresholds, because a falsifier you can argue with is not one. **And each one has
to be able to fire on something other than correct behaviour** — a tripwire aimed at your own
week is worse than no falsifier at all.

1. **In Session 1, the engine disagrees with the model.** The calibration measurement finding
   any channel more than 1/255, or any ratio more than 0.05, from what Chromium actually paints.
   This is first because it fires first, before anything is deleted. `encodeSrgb` is a
   per-channel clamp — a *model* of gamut clipping — and the entire "none estimated" claim rests
   on that model being what the engine does. If it diverges: stop the week, make the compiler
   gamut-map the way the engine does, and until it is fixed the README says "solved against a
   measured sRGB model" rather than "measured". The cut itself does not reverse — a compiler with
   a fixable colour-mapping bug is still the only thing here with a defensible claim — but the
   week's ordering does, and the positioning does.
2. **By 2026-12-01: a vendor ships a rendered-page design gate natively.** Claude Code, Cursor
   or Playwright shipping computed-contrast or token-conformance auditing against the rendered
   page kills the only moat in the cut. Reversal: stop promoting, keep `tokengate` as a personal
   tool, spend no further month on it.
3. **By 2026-12-01: an unflagged colour miss.** A token whose measured ratio is below **its own
   declared target** while the compiler emits **no `shortfall` field and no warning**. Stated
   this precisely because the loose version — "a pair below 4.5:1" — is true on **every run, by
   design**, and would have ordered you to abandon the plan on day one. Three targets are
   deliberately sub-AA and documented as such in `lib/design-compiler.ts:107-142`:
   `textDisabled` **3.2** (WCAG 1.4.3 exempts inactive controls, and a disabled control that
   meets 4.5:1 does not read as unavailable), `borderStrong` **3** (WCAG 1.4.11's non-text
   floor), `chart` **4** (3:1 floor plus headroom). Those three plus every `--chart-N` are
   exempt, they go in the README and `WHY.md` so a report about them is answered before it is
   filed, and a test asserts the exemption table and `TARGETS` agree. Equally **not**
   falsifying: a recorded shortfall with its warning — a vivid yellow asked for 4.6:1 is
   physically unreachable in sRGB, and `solveWithChromaFallback` (lines 435-453) correctly backs
   chroma off to 0.02 and then reports the remaining gap. Shipping a measured shortfall with a
   warning is the honest outcome; shipping an unmeasured one is the defect.
4. **Within 30 days of the Marketplace listing: of the PRs you opened, none of the findings is
   accepted** — maintainers close them, dispute the numbers, or say the finding is intentional.
   Two or more *accepted* findings means the blocking rules identify defects real maintainers
   agree are defects, which is the product working. Zero accepted out of five or more means the
   rules are not finding things people care about. Size the reversal by which rules got
   disputed: if the disputes land on the four layout-engine-dependent error rules
   (`horizontal-overflow`, `zoom-overflow`, `zoom-clipping`, `console-error`), demote those four
   to warnings and keep the six others blocking; if the disputes land on the six, **the rendered
   gate is the wrong product and `contract-only` becomes the default mode** — which is an
   executable reversal precisely because Defect 6 gave that mode its own fail-closed predicate,
   its own exit rows and its own Action path. Without that work this falsifier would have pointed
   at a half of the product that could not fail closed, which is to say at nothing. The
   rendered gate is then kept as an opt-in `--render` for the people who want it, and
   `visual-gate.ts` + `visual-fixtures.ts` stop being the maintenance centre of the package.
   This is the falsifier that covers the likely case, and unlike a download count it can come
   back positive.
5. **Within 30 days: two or more independent people ask whether it can also run their
   lint/test/swarm.** That means the generic tooling was load-bearing after all. Reversal:
   restore `gate-runner`'s generic half from the archive using the session-1 procedure at the
   session-1 measured cost.
6. **Anyone offers to maintain Layer B, or a single external team reports running swarm or loop
   end to end.** That is the one piece of evidence the orchestration layer has a user, and it is
   cheap to honour because the branch exists.
7. **Within 30 days: two or more users ask for contract-and-test generation for components they
   already have.** That is the frozen component factory's revival condition arriving, and 2,284
   lines plus 514 lines of tests come back off the branch rather than being rewritten.
8. **Within 14 days of the listing: more than one in three Action runs exits 2.** That is the
   browser-provisioning path failing in the wild rather than the design rules failing, and the
   exit-code split is what makes it measurable. Reversal: make `mode: contract-only` the Action's
   default and ship the container-action variant as the documented render path, since it removes
   the install step entirely.
9. **Within 30 days: nobody who installs the hook keeps it** — the one signal specific to the
   component this plan reversed its own cut on. Concretely: the hook denies a write, and the
   response is to remove the hook from `settings.json` rather than fix the write (visible if
   anyone reports it, and visible in your own use immediately). A deny that people route around
   is a false positive with extra steps. Reversal: demote the hook's rules to `warn`-only
   output (the PreToolUse `ask` decision rather than `deny`) and leave `deny` to the CI gate.

Note what is *not* on this list: npm downloads. You have already proved they are bots, mirrors
and your own CI — 467 of 715 on two release days. Measuring the cut by downloads would be
measuring it with the instrument you demonstrated is broken.

---

## Checks this answer has to pass

- [x] Every one of the 82 source files is in exactly one of SHIP / FREEZE / ARCHIVE, and the
      three buckets sum to 22,662. The one file that is split (`lib/ui/detect.ts`, 70 ship /
      225 freeze) is counted on both sides so the total still reconciles rather than
      residualising.
- [x] Nothing that can change the recommendation is scheduled after something irreversible: the
      calibration measurement is Session 1 item 1, ahead of the tag and of every deletion, with
      a stated numeric go/no-go and a stated consequence for the README.
- [x] Every component disposition is consistent with the keep/cut filter that justifies it. The
      one component whose cut rationale did not survive that test (`commands/hook.ts` — a vendor
      hook config cannot lint pending content, and the hook is the only shipped surface that
      enforces without model cooperation) is kept and rewritten, not deleted and restored
      through the five-step procedure days later.
- [x] All 27 `template/` files have a stated outcome, `"files"` is narrowed so no unassigned
      file can reach the tarball, and the one config file a user edits contains no key that no
      shipped line reads — enforced by a test, because the nominated markdown guard provably
      cannot see dead JSON keys.
- [x] The deletion is ordered *after* the enforcement fixes, so no interruption can leave
      `main` in the state this answer calls the worst available. Sessions 1 and 2 are each a
      standalone improvement to the package as it exists today.
- [x] An hours budget is stated (17-21 h / 5 sessions), each session names what is droppable,
      and the one session that must not be interrupted is identified and de-risked by the
      session before it.
- [x] Every shipped command's full call path exists in the shipped set, the configuration that
      activates it is written by a shipped command, and **every value that configuration needs
      can actually be produced**: the mode from detection evidence, the port from a framework
      table corrected by the dev server's own announcement, and the routes from a specified
      ~70-line enumerator over a dependency already in `package.json` — with provenance printed
      per route, a warning when only `/` was found, and the audited route count in every summary.
- [x] `check` fails closed on **the condition that matters in the mode it is in**, not on gate
      count: both gates carry a machine-readable `code`, `enforced` requires a real verdict
      rather than a `status`, and the contract gate has its own fail-closed predicate
      (`no-contract` / `no-ui-source`) so the browser-free half can both pass honestly and fail
      closed.
- [x] A missing browser is distinguishable in code from a design failure. The verdict `code`
      exists because `runVisualGate` returns `status: 'failed'` for a missing Playwright today
      (`visual-gate.ts:551-562`), so a `status`-only predicate would have stamped a run that
      opened no page as enforced; exit 2 covers environment errors, `--allow-unenforced` cannot
      convert an exit 2, and the stale `'"visual": false'` hint is rewritten.
- [x] Every falsifier has an executable reversal on the product this plan actually ships —
      including falsifier 4's `contract-only` branch, which is only executable because that mode
      has a fail-closed predicate, exit rows and an Action path.
- [x] Every falsifier can fire only on a defect: the colour falsifier excludes the three
      documented sub-AA targets and the recorded-shortfall path, both verified in
      `lib/design-compiler.ts:107-142` and `435-453`, and the exemption table ships.
- [x] The named public `index.ts` surface compiles: `design-audit` and `design-contract` both
      export `evaluate`, `summarize`, `formatFindings` and `RULE_SEVERITY`
      (`design-audit.ts:996-1012`, `design-contract.ts:454-466`), so the barrel aliases them
      explicitly, and `tests/public-api.test.ts` exercises the result rather than only declaring
      it. The answer states that this surface is being written, not trimmed.
- [x] The distribution channel can obtain a browser, or skip needing one: the Action installs and
      caches a pinned Chromium in named steps and takes a `mode: contract-only` input that skips
      them, the release verification is split into a no-browser packaging check and a
      with-browser functional check, and a rejected alternative (container action) is named with
      its limitation.
- [x] Every rule count, severity split and line count is read off the current tree (20 rendered
      rules at 10 error / 10 warn; 9 static rules at 7 error / 2 warn;
      `template/.yuva/config.json` is 8 lines; `glob` is already a runtime dependency), and the
      shipped rule reference is generated from both tables with a drift test.
- [x] No restore claim stronger than what session 1 rehearses, inside a stated time box, with a
      written outcome whether it succeeds or not.
- [x] Nothing is published that could change the behaviour of an existing install — in
      particular no minor-version release that removes a command, changes what a hook denies, or
      removes a hook.
- [x] Every mitigation offered against the maintenance risk is a change from today's code, and
      the one that would have been a regression (`peerDependencies`) is retracted with the
      mechanism spelled out rather than quietly dropped.
- [x] No shipped document asserts a rule the shipped code cannot enforce.
- [x] No step needs money, headcount, a community, a rewrite, or a user interview.
