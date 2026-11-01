/**
 * `yuva ui` — emit components into the project this is run in.
 *
 * The components are VENDORED, not imported from a package. The user owns the
 * files and can edit them, which matters because a component contract is a
 * project-specific document and a dependency cannot carry one. The cost is that
 * updates are not automatic, which is the right trade for code whose whole
 * point is to be adapted.
 *
 * Nothing is written without the framework being detected from evidence, and
 * nothing is overwritten without `--force`.
 */

import fs from 'fs';
import path from 'path';

import { parseFlags } from '../arg-utils';
import { box, log, table } from '../colors';
import * as P from '../paths';
import { detectTarget, SUPPORTED_FRAMEWORKS } from '../ui/detect';
import type { Framework, Styling, UiTarget } from '../ui/detect';
import { catalogue, emit, REGISTRY } from '../ui/registry';

const BOOLEANS = ['force', 'dry-run', 'json'];

type Flags = Record<string, string | true>;

function uiCommand(args: string[] = [], targetDir = process.cwd()): unknown {
  const { positional, flags } = parseFlags(args, { booleans: BOOLEANS });
  const subcommand = positional[0] || 'list';

  switch (subcommand) {
    case 'add':
      return addComponents(positional.slice(1), targetDir, flags);
    case 'list':
      return listComponents();
    case 'detect':
      return printDetection(targetDir, flags);
    default:
      log(`Unknown subcommand: ${subcommand}`, 'red');
      usage();
      process.exitCode = 1;
      return null;
  }
}

function usage(): void {
  log('');
  log('  yuva ui add <name...>   Emit components, their styles, contracts and tests', 'bright');
  log('  yuva ui list            Show every component available');
  log('  yuva ui detect          Show what would be emitted into this project');
  log('');
  log('  Flags:', 'bright');
  log('    --framework <name>   Override detection (react)');
  log('    --styling <name>     Override detection (css-modules | plain-css)');
  log('    --dir <path>         Where components go');
  log('    --dry-run            Print what would be written, write nothing');
  log('    --force              Overwrite existing files');
  log('');
}

const str = (flags: Flags, key: string): string | null => {
  const v = flags[key];
  return typeof v === 'string' ? v : null;
};

/* ==========================================================================
   list / detect
   ========================================================================== */

function listComponents(): unknown {
  box('Available Components');
  const rows = catalogue().map((c) => [
    c.name,
    `tier ${c.tier}`,
    c.frameworks,
    c.purpose.length > 64 ? `${c.purpose.slice(0, 61)}...` : c.purpose,
  ]);
  table(['Name', 'Tier', 'Renders for', 'Purpose'], rows);
  log('');
  log('  Every component ships four files: the source, its stylesheet, its', 'dim');
  log('  twelve-section contract, and a behaviour test. All four are generated', 'dim');
  log('  from one spec, so the contract cannot drift from the code.', 'dim');
  log('');
  log('  yuva ui add button dialog', 'bright');
  log('');
  return catalogue();
}

/** Apply --framework / --styling / --dir on top of detection. */
function withOverrides(target: UiTarget, flags: Flags): UiTarget {
  const result = { ...target, evidence: [...target.evidence] };

  const framework = str(flags, 'framework');
  if (framework) {
    result.framework = framework as Framework;
    result.frameworkDetected = true;
    result.evidence.push(`framework ${framework}: --framework overrode detection`);
  }

  const styling = str(flags, 'styling');
  if (styling) {
    result.styling = styling as Styling;
    result.stylingDetected = true;
    result.evidence.push(`styling ${styling}: --styling overrode detection`);
  }

  const dir = str(flags, 'dir');
  if (dir) {
    result.componentDir = dir;
    result.componentDirExisted = fs.existsSync(path.join(process.cwd(), dir));
    result.evidence.push(`components ${dir}: --dir overrode detection`);
  }

  return result;
}

function printDetection(targetDir: string, flags: Flags): unknown {
  const target = withOverrides(detectTarget(targetDir), flags);

  if (flags.json === true) {
    log(JSON.stringify(target, null, 2));
    return target;
  }

  box('UI Target Detection');
  table(
    ['Decision', 'Value', 'Source'],
    [
      ['framework', target.framework, target.frameworkDetected ? 'detected' : 'fallback'],
      ['styling', target.styling, target.stylingDetected ? 'detected' : 'assumed'],
      ['build', target.meta, 'detected'],
      ['typescript', String(target.typescript), 'detected'],
      ['components', target.componentDir, target.componentDirExisted ? 'existing dir' : 'convention'],
    ],
  );
  log('');
  log('  Evidence', 'bright');
  for (const line of target.evidence) log(`    ${line}`, 'dim');
  log('');
  reportRendererSupport(target);
  return target;
}

/** Say plainly whether a renderer exists, and what happens when it does not. */
function reportRendererSupport(target: UiTarget): void {
  if (SUPPORTED_FRAMEWORKS.includes(target.framework)) {
    log(`  A ${target.framework} renderer exists. Component source will be generated.`, 'green');
    log('');
    return;
  }

  log(`  No ${target.framework} renderer yet.`, 'yellow');
  log('');
  log('  The stylesheet, the twelve-section contract and the behaviour test are', 'dim');
  log('  framework-neutral and WILL still be generated. Only the component', 'dim');
  log('  source is skipped, so you write that one file against a real contract', 'dim');
  log('  instead of against prose.', 'dim');
  log('');
  log(`  Renderers available today: ${SUPPORTED_FRAMEWORKS.join(', ')}.`, 'dim');
  log('  Override with --framework if the detection is wrong.', 'dim');
  log('');
}

/* ==========================================================================
   add
   ========================================================================== */

function addComponents(names: string[], targetDir: string, flags: Flags): unknown {
  box('Add Components');

  if (names.length === 0) {
    log('\n  Name at least one component.\n', 'yellow');
    log(`  Available: ${Object.keys(REGISTRY).join(', ')}\n`, 'dim');
    usage();
    process.exitCode = 1;
    return null;
  }

  const target = withOverrides(detectTarget(targetDir), flags);
  const dryRun = flags['dry-run'] === true;
  const force = flags.force === true;

  log('');
  log(
    `  ${target.framework} · ${target.styling} · ${target.typescript ? 'typescript' : 'javascript'} · ${target.componentDir}`,
    'bright',
  );
  if (!target.frameworkDetected) {
    log('  No framework dependency found. Pass --framework if that is wrong.', 'yellow');
  }
  log('');

  const result = emit(names, target);

  if (result.problems.length > 0) {
    for (const problem of result.problems) log(`  ${problem}`, 'red');
    log('');
    process.exitCode = 1;
    return result;
  }

  if (result.pulledIn.length > 0) {
    log(`  Also adding ${result.pulledIn.join(', ')} — required by what you asked for.`, 'dim');
    log('');
  }

  // Check every path before writing any of them. A half-applied add leaves a
  // component whose contract or stylesheet is missing, which is worse than a
  // clean refusal.
  const existing = result.files.filter((f) => fs.existsSync(path.join(targetDir, f.path)));
  if (existing.length > 0 && !force && !dryRun) {
    log(`  ${existing.length} file(s) already exist. Nothing was written.`, 'yellow');
    for (const f of existing) log(`    ${f.path}`, 'dim');
    log('');
    log('  These are yours to edit, so they are not replaced silently. Either:', 'dim');
    log('    yuva ui add <name> --force      overwrite them');
    log('    yuva ui add <name> --dir <path> emit somewhere else');
    log('');
    process.exitCode = 1;
    return result;
  }

  const rows: string[][] = [];
  for (const file of result.files) {
    const abs = path.join(targetDir, file.path);
    const replacing = fs.existsSync(abs);
    if (!dryRun) {
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, file.contents);
    }
    rows.push([
      file.path,
      file.kind,
      `${Math.max(1, Math.round(file.contents.length / 1024))} KB`,
      dryRun ? 'would write' : replacing ? 'replaced' : 'wrote',
    ]);
  }
  table(['File', 'Kind', 'Size', ''], rows);
  log('');

  if (dryRun) {
    log('  --dry-run: nothing was written.', 'yellow');
    log('');
    return result;
  }

  if (!target.e2eAvailable) {
    log('  No behaviour tests: `e2e` is not available in this project.', 'yellow');
    log('  They import from it, and an unresolvable import would make every', 'dim');
    log('  fixture an implicit any and fail your typecheck. Install it and', 'dim');
    log('  re-run to get them:', 'dim');
    log('    yuva e2e init');
    log('');
    log('  Each contract above still lists the keyboard and focus behaviour that', 'dim');
    log('  no screenshot can check. That is what the tests would assert.', 'dim');
    log('');
  }

  const missingRenderer = result.files.every((f) => f.kind !== 'component');
  if (missingRenderer) {
    log(`  No component source: there is no ${target.framework} renderer yet.`, 'yellow');
    log('  The contract and stylesheet above are complete. Write the component', 'dim');
    log('  against the contract, then verify it with `yuva e2e`.', 'dim');
    log('');
  }

  reportTokenGap(targetDir, result.tokens);

  log('  Next:', 'bright');
  log('    yuva gates              check tokens, literals and tiers');
  log('    yuva gate visual        render and audit the result');
  log('    yuva e2e                run the behaviour tests');
  log('');

  return result;
}

/**
 * Warn when a component needs a token the project does not declare.
 *
 * This is the failure that would otherwise surface as a component rendering
 * with no colour at all: `var(--danger-fg)` resolves to nothing if the token
 * file predates it, and CSS fails silently. Checking it here turns an invisible
 * blank button into one line of output.
 */
function reportTokenGap(targetDir: string, needed: string[]): void {
  const contractFile = P.designContractFile(targetDir);
  if (!fs.existsSync(contractFile)) {
    log('  No docs/design-contract.json, so the tokens these components use are', 'yellow');
    log('  not declared anywhere. Compile a token system first:', 'yellow');
    log('    yuva design init');
    log('');
    return;
  }

  let declared: string[] = [];
  try {
    const parsed = JSON.parse(fs.readFileSync(contractFile, 'utf8')) as {
      tokens?: { semantic?: string[] };
    };
    declared = parsed.tokens?.semantic ?? [];
  } catch {
    log('  docs/design-contract.json could not be parsed; skipped the token check.', 'yellow');
    log('');
    return;
  }

  const missing = needed.filter((t) => !declared.includes(t));
  if (missing.length === 0) {
    log(`  All ${needed.length} tokens these components use are declared.`, 'green');
    log('');
    return;
  }

  log(`  ${missing.length} token(s) these components use are NOT declared:`, 'yellow');
  log(`    ${missing.join(' ')}`, 'dim');
  log('');
  log('  CSS fails silently on an undefined custom property, so a control will', 'dim');
  log('  render with no colour rather than erroring. Recompile the tokens:', 'dim');
  log('    yuva design init --force');
  log('');
}

export = uiCommand;
