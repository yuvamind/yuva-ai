#!/usr/bin/env node

import { log, box } from '../lib/colors';
import { packageVersion } from '../lib/pkg-root';

// Async commands (swarm, loop, worker) are dispatched without await, so a
// rejection inside one would otherwise vanish with a zero exit code — the
// caller would think the command succeeded.
process.on('unhandledRejection', (err) => {
  const message = err && (err as Error).stack ? (err as Error).stack : String(err);
  process.stderr.write(`\nyuva: unexpected error\n${message}\n`);
  process.exit(1);
});

// Parse flags
const args = process.argv.slice(2);
// Extract --type <value> before general flag parsing
let typeFlag = null;
const argsWithoutType = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--type' && i + 1 < args.length) {
    typeFlag = args[i + 1];
    i++; // skip value
  } else {
    argsWithoutType.push(args[i]);
  }
}

const flags = {
  force: argsWithoutType.includes('--force'),
  dryRun: argsWithoutType.includes('--dry-run'),
  verbose: argsWithoutType.includes('--verbose'),
  all: argsWithoutType.includes('--all'),
  version: argsWithoutType.includes('--version') || argsWithoutType.includes('-v'),
  type: typeFlag,
};

// Remove flags from args
const commands = argsWithoutType.filter(a => !a.startsWith('--') && !a.startsWith('-v'));
const command = commands[0];
const subArgs = commands.slice(1);

// Version check
if (flags.version) {
  console.log(`yuva-ai v${packageVersion()}`);
  process.exit(0);
}

// Set up verbose logging
if (flags.verbose) {
  // Lazily required, as before: the logger is only constructed under --verbose.
  const { getLogger } = require('../lib/logger') as typeof import('../lib/logger');
  getLogger({ verbose: true });
}

// Load color utilities

// Swarm/gate commands parse their own --flags (e.g. --role, --summary),
// so hand them the raw args that follow the command name.
function rawSubArgs() {
  return args.slice(args.indexOf(command) + 1);
}

function showHelp() {
  box(`Yuva AI v${packageVersion()}`);

  log('Usage:', 'bright');
  log('  yuva <command> [options]\n');

  log('Setup Commands:', 'bright');
  log('  init              Initialize for AI tool (interactive, auto-detects)');
  log('  init --all        Generate native configs for ALL supported tools');
  log('  init --tool <n>   Initialize for specific tool (skip prompt)');
  log('  upgrade           Update/migrate to latest format');
  log('  update            Update yuva-ai and regenerate all configs');
  log('  doctor            Diagnose setup issues\n');

  log('Agent Commands:', 'bright');
  log('  agent show <name> Get full agent prompt');
  log('  agent list        List all available agents');
  log('  agent orchestrate Scan project context');
  log('  list              List all installed agents');
  log('  add create <name> Create a custom agent');
  log('  add remove <name> Remove an agent\n');

  log('Configuration:', 'bright');
  log('  config            Show/edit configuration');
  log('  config set <k> <v>  Set a config value');
  log('  llm list          List supported LLMs');
  log('  llm use <name>    Switch LLM platform');
  log('  llm generate      Generate configs for all LLMs\n');

  log('Analytics:', 'bright');
  log('  status            Show project status');
  log('  telemetry         Manage usage analytics');
  log('  analytics         View analytics dashboard');
  log('  bench             Agent KPIs from the last swarm run (--json --label "name")\n');

  log('Quality Gates:', 'bright');
  log('  e2e               Run agent-driven behaviour tests (keyboard, focus, states)');
  log('  e2e init          Scaffold e2e.config.ts and starter behaviour tests');
  log('  gate              Run all quality gates (lint, typecheck, test, build)');
  log('  gate list         Show detected gates without running them\n');

  log('Loop Engine (autopilot — zero-touch plan→build→verify→replan):', 'bright');
  log('  loop run "goal"   Fully autonomous: AI plans tasks, workers build,');
  log('                    gates verify, AI reviews & replans until done');
  log('  loop status       Show loop state and task counts');
  log('  loop stop         Signal the loop and all workers to stop\n');

  log('Token Optimizer (cut what you send, not what you get back):', 'bright');
  log('  tokens profile    Token profile of a work package (frozen vs per-task)');
  log('  tokens project    Projected input cost for the current task bus');
  log('  tokens doctor     Find prompt-cache breakers\n');

  log('Swarm (multi-terminal orchestrator/worker mode — DEFAULT for big tasks):', 'bright');
  log('  swarm init        Create the task bus (.yuva/)');
  log('  swarm plan "goal" Print the orchestrator planning brief');
  log('  swarm spawn       Print one worker command per role (you open the terminals)');
  log('                    (--roles executor,tester --cli claude --headless;');
  log('                     --open makes yuva open the terminal windows itself)');
  log('  swarm start       Live dashboard: workers, tasks, auto-verification');
  log('  swarm status      One-shot swarm snapshot');
  log('  task add "title"  Add a task (--role executor|tester|reviewer|...)');
  log('  task done <id>    Complete a task (quality gates enforced)');
  log('  worker next       Claim one task in this terminal (--role <role>)');
  log('  worker boot       Boot an AI CLI as a looping worker (--role --cli)');
  log('  worker start      Headless worker loop (--auto --cli "claude -p")\n');

  log('Session:', 'bright');
  log('  session start     Start a new development session');
  log('  session log       Log a work entry');
  log('  session resume    Resume with full context');
  log('  session save      Save checkpoint');
  log('  session end       End current session\n');

  log('Options:', 'bright');
  log('  --force           Overwrite existing files');
  log('  --dry-run         Preview changes without applying');
  log('  --verbose         Enable detailed logging');
  log('  --version, -v     Show version');
  log('  --skip-npm        Skip npm update (only regenerate configs)\n');

  log('Scan & Security:', 'bright');
  log('  scan              Run code analysis + security scan');
  log('  scan code         Code analysis only (modules, routes, complexity)');
  log('  scan security     Security scan only (deps, secrets, patterns)');
  log('  gates             Run plugin gates (code quality rules)');
  log('  gates list        List available plugin gates\n');

  log('Design (compile a token system instead of hand-writing one):', 'bright');
  log('  design show       Print the solved palette, write nothing');
  log('  design init       Compile tokens.css + the contract from a seed');
  log('                    (--hue 38 --from #c04524 --chroma balanced');
  log('                     --profile operations --density compact');
  log('                     --ratio 1.25 --radius soft --no-dark)');
  log('  design verify     Re-measure tokens.css, detect hand-edits');
  log('  design preview    Emit a fixture page for `gate visual` to audit\n');

  log('Components (vendored source, not a dependency):', 'bright');
  log('  ui list           Every component available');
  log('  ui detect         What would be emitted into this project, and why');
  log('  ui add <name...>  Emit source + styles + C1-C12 contract + behaviour test');
  log('                    (--framework --styling --dir --dry-run --force)\n');

  log('Cost Tracking:', 'bright');
  log('  cost              Show AI cost summary');
  log('  cost set-budget   Set budget limit (USD)');
  log('  cost reset        Reset cost tracking\n');

  log('Neural Graph (code knowledge brain — reduces token costs):', 'bright');
  log('  graph build         Build/update the knowledge graph from codebase');
  log('  graph stats         Show graph statistics');
  log('  graph query <text>  Search for relevant nodes');
  log('  graph context <task> Show context a task would receive');
  log('  graph clear         Clear the graph\n');

  log('Examples:', 'bright');
  log('  npx yuva init');
  log('  npx yuva init opencode');
  log('  npx yuva agent list');
  log('  npx yuva agent show requirements');
  log('  npx yuva agent orchestrate');
  log('  npx yuva llm use gpt');
  log('  npx yuva status\n');

  log('Documentation: https://github.com/yuvamind/yuva-ai\n', 'cyan');
}

// Route commands
switch (command) {
  case 'init': {
    const initCommand = require('../lib/commands/init') as typeof import('../lib/commands/init');
    initCommand({ force: flags.force, dryRun: flags.dryRun, all: flags.all, tool: subArgs[0] || null });
    break;
  }
  case 'agent': {
    const agentCommand = require('../lib/commands/agent') as typeof import('../lib/commands/agent');
    // The generic flag strip above removes --raw; `agent show` needs it.
    agentCommand(argsWithoutType.includes('--raw') ? [...subArgs, '--raw'] : subArgs);
    break;
  }
  case 'status': {
    const statusCommand = require('../lib/commands/status') as typeof import('../lib/commands/status');
    statusCommand();
    break;
  }
  case 'doctor': {
    const doctorCommand = require('../lib/commands/doctor') as typeof import('../lib/commands/doctor');
    doctorCommand();
    break;
  }
  case 'list': {
    const listCommand = require('../lib/commands/list') as typeof import('../lib/commands/list');
    listCommand({ category: subArgs[0] });
    break;
  }
  case 'upgrade': {
    const upgradeCommand = require('../lib/commands/upgrade') as typeof import('../lib/commands/upgrade');
    upgradeCommand({ dryRun: flags.dryRun });
    break;
  }
  case 'update': {
    const updateCommand = require('../lib/commands/update') as typeof import('../lib/commands/update');
    updateCommand({ dryRun: flags.dryRun, skipNpm: args.includes('--skip-npm') });
    break;
  }
  case 'config': {
    const configCommand = require('../lib/commands/config') as typeof import('../lib/commands/config');
    configCommand(subArgs);
    break;
  }
  case 'add': {
    const addCommand = require('../lib/commands/add') as typeof import('../lib/commands/add');
    addCommand(subArgs);
    break;
  }
  case 'llm': {
    const llmCommand = require('../lib/commands/llm') as typeof import('../lib/commands/llm');
    llmCommand(subArgs);
    break;
  }
  case 'telemetry': {
    const telemetryCommand = require('../lib/commands/telemetry') as typeof import('../lib/commands/telemetry');
    telemetryCommand(subArgs);
    break;
  }
  case 'analytics': {
    const analyticsCommand = require('../lib/commands/analytics') as typeof import('../lib/commands/analytics');
    analyticsCommand();
    break;
  }
  case 'session': {
    const sessionCommand = require('../lib/commands/session') as typeof import('../lib/commands/session');
    sessionCommand.run(subArgs, flags);
    break;
  }
  case 'e2e': {
    const e2eCommand = require('../lib/commands/e2e') as typeof import('../lib/commands/e2e');
    e2eCommand(rawSubArgs());
    break;
  }

  case 'gate': {
    const gateCommand = require('../lib/commands/gate') as typeof import('../lib/commands/gate');
    gateCommand(rawSubArgs());
    break;
  }
  case 'tokens': {
    const tokensCommand = require('../lib/commands/tokens') as typeof import('../lib/commands/tokens');
    tokensCommand(rawSubArgs());
    break;
  }
  case 'swarm': {
    const swarmCommand = require('../lib/commands/swarm') as typeof import('../lib/commands/swarm');
    swarmCommand(rawSubArgs());
    break;
  }
  case 'bench': {
    const benchCommand = require('../lib/commands/bench') as typeof import('../lib/commands/bench');
    benchCommand(rawSubArgs());
    break;
  }
  case 'worker': {
    const workerCommand = require('../lib/commands/worker') as typeof import('../lib/commands/worker');
    workerCommand(rawSubArgs());
    break;
  }
  case 'task': {
    const taskCommand = require('../lib/commands/task') as typeof import('../lib/commands/task');
    taskCommand(rawSubArgs());
    break;
  }
  case 'loop': {
    const loopCommand = require('../lib/commands/loop') as typeof import('../lib/commands/loop');
    loopCommand(rawSubArgs());
    break;
  }
  case 'hook': {
    const hookCommand = require('../lib/commands/hook') as typeof import('../lib/commands/hook');
    hookCommand(subArgs);
    break;
  }
  case 'scan': {
    const scanCommand = require('../lib/commands/scan') as typeof import('../lib/commands/scan');
    scanCommand(subArgs);
    break;
  }
  case 'cost': {
    const costCommand = require('../lib/commands/cost') as typeof import('../lib/commands/cost');
    costCommand(subArgs);
    break;
  }
  case 'gates': {
    const gatesCommand = require('../lib/commands/gates') as typeof import('../lib/commands/gates');
    gatesCommand(subArgs);
    break;
  }
  case 'design': {
    // rawSubArgs: design parses its own seed flags (--hue, --chroma, --ratio).
    const designCommand = require('../lib/commands/design') as typeof import('../lib/commands/design');
    designCommand(rawSubArgs());
    break;
  }
  case 'ui': {
    // rawSubArgs: ui parses its own --framework / --styling / --dir overrides.
    const uiCommand = require('../lib/commands/ui') as typeof import('../lib/commands/ui');
    uiCommand(rawSubArgs());
    break;
  }
  case 'graph': {
    const graphCommand = require('../lib/commands/graph') as typeof import('../lib/commands/graph');
    graphCommand(subArgs);
    break;
  }
  case 'help':
  case '--help':
  case '-h':
    showHelp();
    break;
  default:
    if (!command) {
      showHelp();
    } else {
      log(`\n❌ Unknown command: ${command}`, 'red');
      log('   Run "yuva help" for usage.\n', 'reset');
      process.exit(1);
    }
}

// Auto-save session after every command (except session/help/version)
if (command && !['session', 'help', '--help', '-h'].includes(command) && !flags.version) {
  try {
    const { SessionManager } = require('../lib/session-manager') as typeof import('../lib/session-manager');
    const sm = new SessionManager(process.cwd());
    sm.autoSave();
  } catch {}
}
