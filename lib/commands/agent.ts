import path from 'path';
import fs from 'fs';
import { log, box, success, warn, error, info, table } from '../colors';
import { resolvePackagePath } from '../resolve-package';
import { fileExists, readFile } from '../fs-utils';
import { SessionManager } from '../session-manager';
import * as P from '../paths';
import { execFileSync } from 'child_process';
import { TaskBus } from '../task-bus';
import { AGENT_FILES, AGENT_DESCRIPTIONS as MANIFEST_DESCRIPTIONS } from '../agent-manifest';
import { injectContext } from '../prompt-engine';

/** What `yuva agent context` reports about the project; the optional fields are filled in later. */
interface AgentContext {
  hasExistingCode: boolean;
  languages: string[];
  frameworks: string[];
  hasSession: boolean;
  gitStatus: string;
  tool: string;
  suggestedFirstAgent: string;
  mode?: string;
  swarm?: unknown;
  session?: unknown;
  [key: string]: unknown;
}

// Both registries derive from the single agent manifest; the names here are
// kept as local aliases because tests and older code read them by these names.
const AGENT_MAP: Readonly<Record<string, string>> = AGENT_FILES;
const AGENT_DESCRIPTIONS: Readonly<Record<string, string>> = MANIFEST_DESCRIPTIONS;

function agentCommand(args: string[] = []) {
  const action = args[0];

  switch (action) {
    case 'show': {
      const rest = args.slice(1);
      const raw = rest.includes('--raw');
      return showAgent(rest.filter(a => a !== '--raw')[0], { raw });
    }
    case 'list': return listAgents();
    case 'orchestrate': return orchestrate();
    default: showAgentHelp();
  }
}

function showAgentHelp() {
  box('Yuva AI - Agent Commands');
  log('Usage:', 'bright');
  log('  yuva agent show <name>       Get full agent prompt');
  log('  yuva agent list              List all available agents');
  log('  yuva agent orchestrate       Scan project context\n');
  log('Agent names:', 'bright');
  for (const [name, desc] of Object.entries(AGENT_DESCRIPTIONS)) {
    log(`  ${name.padEnd(18)} ${desc}`);
  }
  log('');
}

function showAgent(name: string, { raw = false } = {}) {
  if (!name) {
    error('Agent name required. Run "yuva agent list" to see options.');
    process.exitCode = 1;
    return;
  }

  const targetDir = process.cwd();

  // Prompts carry a {{CONTEXT}} placeholder. The swarm path substitutes it in
  // the work package; this solo path substitutes it here, so an AI that runs
  // `yuva agent show <name>` gets real project state instead of a literal
  // token and a reference to "the context above" that never arrived.
  const emit = (prompt: string) => {
    if (raw) {
      process.stdout.write(prompt);
      return;
    }
    try {
      process.stdout.write(injectContext(prompt, targetDir).prompt);
    } catch {
      // A failed scan must not hide the prompt itself.
      process.stdout.write(prompt);
    }
  };

  // 1. Check local override first
  const localFile = (AGENT_MAP as Record<string, string | undefined>)[name];
  if (localFile) {
    const localPath = path.join(P.promptsDir(targetDir), localFile);
    if (fileExists(localPath)) {
      emit(readFile(localPath)!);
      return;
    }
  }

  // 2. Check custom local agents
  const customPath = path.join(P.promptsDir(targetDir), `${name}agent.md`);
  if (fileExists(customPath)) {
    emit(readFile(customPath)!);
    return;
  }

  // 3. Read from package
  const pkgPath = resolvePackagePath();
  if (!pkgPath) {
    error('Cannot find yuva-ai package. Reinstall with: npm install -g yuva-ai');
    return;
  }

  const fileName = (AGENT_MAP as Record<string, string | undefined>)[name];
  if (!fileName) {
    error(`Unknown agent: ${name}. Run "yuva agent list" to see options.`);
    process.exitCode = 1;
    return;
  }

  const agentPath = path.join(pkgPath, 'template', '.yuva', 'prompts', fileName);
  if (!fileExists(agentPath)) {
    error(`Agent file not found: ${agentPath}`);
    return;
  }

  emit(readFile(agentPath)!);
}

function listAgents() {
  box('Yuva AI - Available Agents');

  const targetDir = process.cwd();
  const rows: string[][] = [];

  for (const [name, desc] of Object.entries(AGENT_DESCRIPTIONS)) {
    // Non-null: AGENT_DESCRIPTIONS and AGENT_MAP are keyed identically.
    const fileName = (AGENT_MAP as Record<string, string | undefined>)[name]!;
    const localPath = path.join(P.promptsDir(targetDir), fileName);
    const source = fileExists(localPath) ? 'local' : 'package';
    rows.push([name, desc, source]);
  }

  table(['Name', 'Purpose', 'Source'], rows);

  // Check for custom local agents
  const promptsDir = P.promptsDir(targetDir);
  if (fileExists(promptsDir)) {
    const allFiles = fs.readdirSync(promptsDir).filter(f => f.endsWith('.md'));
    const knownFiles = Object.values(AGENT_MAP);
    const custom = allFiles.filter(f => !knownFiles.includes(f));
    if (custom.length > 0) {
      log('\nCustom Agents:', 'bright');
      custom.forEach(f => log(`  ${f.replace('.md', '').replace('agent', '')} → ${f}`));
    }
  }

  const hiddenCount = Object.keys(AGENT_MAP).length - Object.keys(AGENT_DESCRIPTIONS).length;
  log(`\nTotal: ${Object.keys(AGENT_DESCRIPTIONS).length} built-in agents` +
    (hiddenCount > 0 ? ` (+${hiddenCount} internal: orchestrator)` : '') + '\n');
}

function orchestrate() {
  const targetDir = process.cwd();
  const result: AgentContext = {
    hasExistingCode: false,
    languages: [],
    frameworks: [],
    hasSession: false,
    gitStatus: 'unknown',
    tool: 'unknown',
    suggestedFirstAgent: 'requirements',
  };

  // Detect existing code
  const codeIndicators = [
    { file: 'package.json', lang: 'javascript' },
    { file: 'tsconfig.json', lang: 'typescript' },
    { file: 'requirements.txt', lang: 'python' },
    { file: 'setup.py', lang: 'python' },
    { file: 'pyproject.toml', lang: 'python' },
    { file: 'go.mod', lang: 'go' },
    { file: 'Cargo.toml', lang: 'rust' },
    { file: 'pom.xml', lang: 'java' },
    { file: 'build.gradle', lang: 'java' },
    { file: 'Gemfile', lang: 'ruby' },
    { file: 'composer.json', lang: 'php' },
    { file: 'pubspec.yaml', lang: 'dart' },
  ];

  for (const { file, lang } of codeIndicators) {
    if (fileExists(path.join(targetDir, file))) {
      result.hasExistingCode = true;
      if (!result.languages.includes(lang)) result.languages.push(lang);
    }
  }

  // Detect source directories
  const srcDirs = ['src', 'lib', 'app', 'pages', 'components', 'api'];
  for (const dir of srcDirs) {
    if (fileExists(path.join(targetDir, dir))) {
      result.hasExistingCode = true;
    }
  }

  // Detect frameworks from package.json
  const pkgPath = path.join(targetDir, 'package.json');
  if (fileExists(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      const frameworkChecks = [
        { dep: 'react', name: 'react' },
        { dep: 'next', name: 'nextjs' },
        { dep: 'vue', name: 'vue' },
        { dep: 'nuxt', name: 'nuxt' },
        { dep: 'express', name: 'express' },
        { dep: 'fastify', name: 'fastify' },
        { dep: '@nestjs/core', name: 'nestjs' },
        { dep: '@angular/core', name: 'angular' },
        { dep: 'svelte', name: 'svelte' },
        { dep: 'hono', name: 'hono' },
      ];
      for (const { dep, name } of frameworkChecks) {
        if (allDeps && allDeps[dep]) result.frameworks.push(name);
      }
    } catch {}
  }

  // Check session
  result.hasSession = fileExists(path.join(P.sessionDir(targetDir), 'state.md')) ||
    fileExists(path.join(targetDir, '.session', 'state.md'));

  // Check git status
  try {
    const status = execFileSync('git', ['status', '--porcelain'], {
      cwd: targetDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    result.gitStatus = status.trim() === '' ? 'clean' : 'dirty';
  } catch {
    result.gitStatus = 'not-a-repo';
  }

  // Detect tool from config
  const configPath = P.configFile(targetDir);
  if (fileExists(configPath)) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      // `tool` is what init writes; `llm` is what older `yuva llm use` wrote.
      result.tool = config.tool || config.llm || 'unknown';
    } catch {}
  }

  // Suggest first agent
  if (result.hasSession) {
    result.suggestedFirstAgent = 'continuity';
  } else if (result.hasExistingCode) {
    result.suggestedFirstAgent = 'existingcode';
  } else {
    result.suggestedFirstAgent = 'requirements';
  }

  // Swarm context — swarm is the DEFAULT flow for multi-step work
  // (set "mode": "solo" in .yuva/config.json to opt out)
  const bus = new TaskBus(targetDir);
  let mode = 'swarm';
  if (fileExists(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      if (cfg.mode) mode = cfg.mode;
    } catch {}
  }
  result.mode = mode;

  if (bus.exists()) {
    const summary = bus.getStatusSummary();
    result.swarm = {
      active: true,
      tasks: summary.counts,
      workers: summary.workers.map(w => ({ id: w.id, role: w.role, status: w.status })),
      instruction: 'Swarm is ACTIVE. To work in this terminal: yuva worker next --role <role>. To orchestrate: yuva swarm start.',
    };
  } else {
    result.swarm = {
      active: false,
      isDefault: mode === 'swarm',
      instruction: mode === 'swarm'
        ? 'DEFAULT FLOW for any multi-step task: 1) yuva swarm init  2) yuva swarm plan "<goal>"  3) yuva task add ... (executor + tester + reviewer tasks with --deps)  4) yuva swarm spawn (prints one worker command per role — show them to the user, who opens the terminals; NEVER pass --open yourself)  5) yuva swarm start (this terminal orchestrates). Use solo mode only for trivial single-file changes or if the user asks.'
        : 'Solo mode configured. Use swarm commands only if the user asks.',
    };
  }

  // Add session context
  const sm = new SessionManager(process.cwd());
  const session = sm.getSession();

  if (session && session.status === 'active') {
    result.session = {
      active: true,
      goal: session.goal,
      phase: session.phase,
      summary: session.summary,
      lastSaved: session.lastSavedAt,
      recentEntries: session.entries.slice(-5).map(e => e.message),
      decisions: session.decisions.map(d => d.what),
      filesChanged: session.filesChanged,
      suggestAgent: 'continuity',
    };
  } else {
    result.session = { active: false };
  }

  // Output as JSON (for AI consumption)
  console.log(JSON.stringify(result, null, 2));
}

export = agentCommand;