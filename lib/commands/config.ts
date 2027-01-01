import { log, box, success, warn } from '../colors';
import { readJSON, writeJSON } from '../fs-utils';
import * as P from '../paths';

// Matches what `yuva init` writes (tool/version/packagePath are identity
// keys init owns; they are preserved on reset, never defaulted here).
const DEFAULTS = {
  tool: 'claude',
  telemetry: false,
  sessionPersistence: true,
  verbose: false,
  mode: 'swarm' // 'swarm' (multi-terminal, default) or 'solo'
};

/** Keys `yuva init` owns; `config reset` keeps them instead of wiping them. */
const IDENTITY_KEYS = ['tool', 'llm', 'llmConfig', 'packagePath', 'version', 'autoDetected'];

/** `visual.routes '["/"]'` → JSON array; `visual.url http://…` → string. */
function parseValue(raw: string): unknown {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (!isNaN(Number(raw)) && raw !== '') return Number(raw);
  try { return JSON.parse(raw); } catch { return raw; }
}

/** Set a possibly dotted key (`visual.url`) on a config object, creating objects on the way. */
function setPath(obj: Record<string, unknown>, key: string, value: unknown) {
  const parts = key.split('.');
  let node = obj;
  for (const part of parts.slice(0, -1)) {
    if (typeof node[part] !== 'object' || node[part] === null || Array.isArray(node[part])) {
      node[part] = {};
    }
    node = node[part] as Record<string, unknown>;
  }
  node[parts[parts.length - 1]] = value;
}

/** Read a possibly dotted key off a config object. */
function getPath(obj: Record<string, unknown>, key: string): unknown {
  let node: unknown = obj;
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined;
    node = (node as Record<string, unknown>)[part];
  }
  return node;
}

function configCommand(args: string[] = []) {
  const targetDir = process.cwd();
  const configPath = P.configFile(targetDir);

  box('Yuva AI - Configuration');

  if (args.length === 0) {
    const config = readJSON(configPath) || DEFAULTS;
    log('Current configuration:\n', 'bright');
    for (const [key, value] of Object.entries({ ...DEFAULTS, ...config })) {
      log(`   ${key}: ${JSON.stringify(value)}`);
    }
    log('\nUsage:', 'bright');
    log('   yuva config set <key> <value>');
    log('   yuva config get <key>');
    log('   yuva config reset\n');
    return;
  }

  const action = args[0];

  if (action === 'set' && args.length >= 3) {
    const key = args[1];
    const value = parseValue(args.slice(2).join(' '));

    const config = readJSON(configPath) || {};
    setPath(config, key, value);
    writeJSON(configPath, config);
    success(`Set ${key} = ${JSON.stringify(value)}\n`);
  } else if (action === 'get' && args[1]) {
    const config = readJSON(configPath) || DEFAULTS;
    let value = getPath(config, args[1]);
    if (value === undefined) value = getPath(DEFAULTS as Record<string, unknown>, args[1]);
    log(`${args[1]}: ${JSON.stringify(value)}\n`);
  } else if (action === 'reset') {
    // Reset the tunables; keep the identity keys init wrote, or the project
    // loses its tool/packagePath/version and doctor starts warning.
    const existing = readJSON(configPath) || {};
    const kept = Object.fromEntries(
      IDENTITY_KEYS.filter(k => existing[k] !== undefined).map(k => [k, existing[k]]),
    );
    writeJSON(configPath, { ...DEFAULTS, ...kept });
    success('Configuration reset to defaults (tool/version kept).\n');
  } else {
    warn('Usage: yuva config [set <key> <value> | get <key> | reset]\n');
  }
}

export = configCommand;