import path from 'path';
import fs from 'fs';
import { log, box, table } from '../colors';
import { fileExists } from '../fs-utils';
import { resolvePackagePath } from '../resolve-package';
import * as P from '../paths';
import { visibleAgents, AGENT_FILES } from '../agent-manifest';

// file -> display name, derived from the one agent manifest so this listing
// can never fall behind `yuva agent list` again.
const DEV_AGENTS: Record<string, string> = Object.fromEntries(
  visibleAgents().map(a => [a.file, a.description]),
);

function listCommand(options = {}) {
  const targetDir = process.cwd();

  box('Yuva AI - Agents');

  const pkgPath = resolvePackagePath();
  const pkgPrompts = pkgPath ? path.join(pkgPath, 'template', '.yuva', 'prompts') : null;
  const localPrompts = P.promptsDir(targetDir);

  log('Development Agents:', 'bright');
  const rows = [];
  for (const [file, name] of Object.entries(DEV_AGENTS)) {
    const inPackage = pkgPrompts && fileExists(path.join(pkgPrompts, file));
    const inLocal = fileExists(path.join(localPrompts, file));
    const source = inLocal ? 'local' : inPackage ? 'package' : 'missing';
    const status = source !== 'missing' ? '\u2705' : '\u274C';
    rows.push([status, name, file, source]);
  }
  table(['', 'Agent', 'File', 'Source'], rows);

  // Check for custom agents (anything not in the manifest, hidden agents included)
  if (fileExists(localPrompts)) {
    const allLocal = fs.readdirSync(localPrompts).filter(f => f.endsWith('.md'));
    const knownFiles = Object.values(AGENT_FILES);
    const custom = allLocal.filter(f => !knownFiles.includes(f));
    if (custom.length > 0) {
      log('\nCustom Agents:', 'bright');
      // `<name>agent.md` is the custom-agent convention (yuva add create <name>)
      const customRows = custom.map(f => ['\u2705', f.replace(/agent\.md$/, '').replace(/\.md$/, ''), f, 'local']);
      table(['', 'Agent', 'File', 'Source'], customRows);
    }
  }

  log(`\n   Total: ${Object.keys(DEV_AGENTS).length} built-in development agents\n`);
}

export = listCommand;