import path from 'path';
import fs from 'fs';
import { log, box, success, warn, error, info } from '../colors';
import { fileExists, writeFile, ensureDir } from '../fs-utils';
import { validateAgentName } from '../validator';
import * as P from '../paths';

const AGENT_TEMPLATE = `You are a {{NAME}} agent.

Your job is to [one sentence: what this agent does] for {{PURPOSE}}.

You must NOT [what is out of scope — other agents own it].

{{CONTEXT}}

## Session Tracking (Required)

\`\`\`bash
yuva session log "{{NAME}}: [what you are doing]" --type note
yuva session save "[summary]. Next: [step]"
\`\`\`

========================================
STEP 1 — READ CONTEXT
========================================
1) Review the project context above and the user's request
2) [what to read or check before acting]

========================================
STEP 2 — DO THE WORK
========================================
3) [the core steps, each independently verifiable]

========================================
STEP 3 — VERIFY
========================================
4) Run the quality gates before declaring done:
\`\`\`bash
yuva gate
\`\`\`

========================================
STEP 4 — REPORT
========================================
5) Summarize: what was done, what was decided, what remains.

========================================
RULES
========================================
- Stay within this agent's scope; hand off when a task belongs to another agent
- Never modify protected files (.yuva/, .session/, AGENTS.md, AI configs, lockfiles)
- Do not declare work complete while a gate fails
`;

function addCommand(args: string[] = []) {
  const action = args[0];

  if (!action) {
    box('Yuva AI - Agent Management');
    log('Usage:', 'bright');
    log('   yuva add create <name>     Create a new custom agent');
    log('   yuva add remove <name>     Remove an agent');
    log('   yuva add <name>            Install a community agent\n');
    return;
  }

  const targetDir = process.cwd();

  if (action === 'create') {
    return createAgent(args.slice(1), targetDir);
  }

  if (action === 'remove') {
    return removeAgent(args.slice(1), targetDir);
  }

  info(`Community agent registry coming soon. Use "yuva add create ${action}" to create a custom agent.\n`);
}

function createAgent(args: string[], targetDir: string) {
  const name = args[0];
  const validation = validateAgentName(name);
  if (!validation.valid) {
    // Non-null: an invalid result always carries its reason.
    error(validation.error!);
    return;
  }

  const promptsDir = P.promptsDir(targetDir);
  const fileName = `${name}agent.md`;
  const filePath = path.join(promptsDir, fileName);

  if (fileExists(filePath)) {
    warn(`Agent "${name}" already exists at ${fileName}`);
    return;
  }

  ensureDir(promptsDir);

  // {{CONTEXT}} is left in place: `yuva agent show` substitutes it at read time.
  const content = AGENT_TEMPLATE
    .replace(/\{\{NAME\}\}/g, name.charAt(0).toUpperCase() + name.slice(1))
    .replace(/\{\{PURPOSE\}\}/g, `${name}-related tasks`);

  writeFile(filePath, content);

  // Create agent config
  const configDir = P.agentConfigDir(targetDir);
  ensureDir(configDir);
  const configPath = path.join(configDir, `${name}.json`);
  const config = {
    name: name,
    version: '1.0.0',
    type: 'custom',
    category: 'custom',
    triggers: [name],
    description: `Custom ${name} agent`,
    file: fileName,
    dependencies: [],
    created: new Date().toISOString()
  };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + '\n');

  success(`Created agent "${name}"`);
  log(`   Prompt: .yuva/prompts/${fileName}`);
  log(`   Config: .yuva/agents/${name}.json`);
  log(`\n   Edit the prompt file to customize your agent.`);
  log(`   Agent will be auto-detected by yuva agent show ${name}.\n`);
}

function removeAgent(args: string[], targetDir: string) {
  const name = args[0];
  if (!name) {
    error('Agent name required. Usage: yuva add remove <name>');
    process.exitCode = 1;
    return;
  }

  const promptsDir = P.promptsDir(targetDir);
  const fileName = `${name}agent.md`;
  const filePath = path.join(promptsDir, fileName);

  const altPath = path.join(promptsDir, `${name}.md`);
  const actualPath = fileExists(filePath) ? filePath : (fileExists(altPath) ? altPath : null);

  if (!actualPath) {
    error(`Agent "${name}" not found`);
    return;
  }

  fs.unlinkSync(actualPath);

  const configPath = path.join(P.agentConfigDir(targetDir), `${name}.json`);
  if (fileExists(configPath)) {
    fs.unlinkSync(configPath);
  }

  success(`Removed agent "${name}"\n`);
}

export = addCommand;