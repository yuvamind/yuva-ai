import path from 'path';
import os from 'os';
import fs from 'fs';
import { log, success, warn, box, info, error } from '../colors';
import { fileExists, ensureDir, writeJSON, writeFile } from '../fs-utils';
import { resolvePackagePath } from '../resolve-package';
import { detectTool } from '../detect-tool';
import { getLLMConfig, LLM_CONFIGS } from '../llm-adapters';
import { generateNativeConfig, generateAllNativeConfigs, updateGitignore, getAgentsMdContent } from '../native-configs';
import { GraphBuilder } from '../graph-builder';
import { confirm, select } from '../prompt-utils';
import { installConfigAssets, bundledConfigAssets } from '../config-assets';
import * as P from '../paths';

interface InitOptions {
  force?: boolean;
  dryRun?: boolean;
  all?: boolean;
  tool?: string | null;
  /** Forwarded to confirm(): scripted answer for non-interactive runs. */
  testInput?: string;
}

async function initCommand(options: InitOptions = {}) {
  const targetDir = process.cwd();
  const force = options.force || false;
  const dryRun = options.dryRun || false;
  const all = options.all || false;
  const requestedTool = options.tool || null;

  box('Yuva AI - Setup');

  // Check for existing setup
  const hasAgentsMd = fileExists(path.join(targetDir, 'AGENTS.md'));
  if (hasAgentsMd && !force) {
    warn('AGENTS.md already exists.');
    log('   Use --force to overwrite.\n', 'yellow');
    process.exit(1);
  }

  // Resolve package path
  const pkgPath = resolvePackagePath();
  if (!pkgPath) {
    error('Cannot find yuva-ai package. Try reinstalling.');
    process.exit(1);
  }

  // Determine tool(s)
  let selectedTool = requestedTool;

  if (!all && !selectedTool) {
    // Auto-detect and confirm
    const detected = detectTool(targetDir);
    const llmConfig = getLLMConfig(detected);
    const detectedName = llmConfig ? llmConfig.name : detected;

    info(`Detected: ${detectedName}`);

    // Without a terminal there is nobody to answer the prompt: readline sees
    // EOF immediately and this used to exit 0 having written nothing at all.
    // Say what to run instead of failing silently.
    if (!process.stdin.isTTY && options.testInput === undefined) {
      error('`yuva init` needs a terminal to confirm the detected tool.');
      info(`Non-interactive? Name the tool instead:  yuva init ${detected}`);
      info('Or generate configs for every supported tool:  yuva init --all');
      process.exitCode = 1;
      return;
    }

    const useDetected = await confirm(`Use ${detectedName}?`, options);
    if (useDetected) {
      selectedTool = detected;
    } else {
      // Show selection list
      const toolOptions = Object.entries(LLM_CONFIGS).map(([id, config]) => ({
        id,
        name: config.name,
        category: config.category === 'commercial' ? 'Commercial' :
                  config.category === 'terminal' ? 'Terminal / CLI' :
                  config.category === 'open-source' ? 'Open Source' : 'Other',
      }));

      selectedTool = await select('Which AI tool are you using?', toolOptions, options);
      if (!selectedTool) {
        error('No tool selected. Exiting.');
        process.exit(1);
      }
    }
  }

  const llmConfig = selectedTool ? getLLMConfig(selectedTool) : null;
  const toolName = llmConfig ? llmConfig.name : (all ? 'All Tools' : selectedTool);

  info(`Configuring for: ${toolName}\n`);

  if (dryRun) {
    info('DRY RUN - No files will be created.\n');
    info('Would create:');
    log('   AGENTS.md (orchestrator)');
    log('   .yuva/config.json');
    log('   .yuva/agents.md (agent index)');
    const wouldInstall = bundledConfigAssets(targetDir, path.join(pkgPath, 'template'));
    if (wouldInstall.length > 0) {
      log(`   ${wouldInstall.length} standards + templates (.yuva/standards/, .yuva/templates/)`);
    }
    if (all) {
      log('   Native configs for ALL supported tools');
    } else if (selectedTool) {
      const tmpDry = path.join(os.tmpdir(), 'yuva-dry-' + Date.now());
      const files = generateNativeConfig(selectedTool, tmpDry);
      files.forEach((f: string) => log(`   ${f} (native config)`));
      fs.rmSync(tmpDry, { recursive: true, force: true });
    }
    log('   .gitignore (updated)');
    return;
  }

  const createdFiles = [];

  try {
    // 1. Write AGENTS.md from the one per-tool guidance source
    //    (lib/native-configs.ts getBaseTemplate — template/AGENTS.md is the
    //    committed rendering of the same content, kept in step by a test).
    const templatePath = path.join(pkgPath, 'template');
    writeFile(path.join(targetDir, 'AGENTS.md'), getAgentsMdContent());
    createdFiles.push('AGENTS.md');

    // 2. Create .yuva/config.json
    const configDir = P.configDir(targetDir);
    ensureDir(configDir);
    // .yuva/ is committed; only .yuva/run/ (task bus, sessions, caches) is not
    P.ensureGitignore(targetDir);

    const pkg = require(path.join(pkgPath, 'package.json'));
    const config = {
      tool: selectedTool || 'all',
      packagePath: pkgPath,
      version: pkg.version,
      autoDetected: !requestedTool && !all,
      telemetry: false,
      sessionPersistence: true,
    };
    writeJSON(path.join(configDir, 'config.json'), config);
    createdFiles.push('.yuva/config.json');

    // 3. Copy agents.md index
    const agentsIndexSrc = P.agentsIndex(templatePath);
    if (fileExists(agentsIndexSrc)) {
      fs.copyFileSync(agentsIndexSrc, path.join(configDir, 'agents.md'));
      createdFiles.push('.yuva/agents.md');
    }

    // 4. Install the standards and templates the agents are told to read.
    //    The design chain names these by path (.yuva/standards/designsystem.md),
    //    so without them on disk the instruction points at nothing.
    const assets = installConfigAssets(targetDir, templatePath, { force });
    createdFiles.push(...assets);

    // 5. Generate native configs
    if (all) {
      const result = generateAllNativeConfigs(targetDir);
      createdFiles.push(...result.files);
      info(`Generated native configs for ${result.tools.length} tools`);
    } else if (selectedTool) {
      const files = generateNativeConfig(selectedTool, targetDir);
      createdFiles.push(...files);
    }

    // 6. Update .gitignore
    updateGitignore(targetDir);
    createdFiles.push('.gitignore (updated)');

    // 7. Build neural graph (auto-scan the codebase)
    try {
      const builder = new GraphBuilder(targetDir);
      const graphResult = builder.build();
      if (graphResult.stats.totalNodes > 0) {
        createdFiles.push('.yuva/graph/graph.json (neural graph)');
        info(`Neural graph: ${graphResult.stats.totalNodes} nodes, ${graphResult.stats.totalEdges} edges built in ${graphResult.duration}ms`);
      }
    } catch (err) { /* graph build failed during init — non-critical */ }

    // Success output
    success('Created files:');
    createdFiles.forEach(f => log(`   ${f}`));

    box('Setup Complete!', 'green');

    log(`\nConfigured for: ${toolName}`, 'bright');
    log(`Agent prompts served from: ${pkgPath}\n`);

    log('Quick start:', 'bright');
    log('  1. Open this project in your AI tool');
    log('  2. The AI reads its native config and uses yuva commands');
    log('  3. Tell it what you want to build\n');

    log('Commands:', 'bright');
    log('  yuva agent list        List all agents');
    log('  yuva agent show <name> Get agent prompt');
    log('  yuva agent orchestrate Scan project context');
    log('  yuva init --all        Generate configs for all tools');
    log('  yuva init --force      Regenerate configs\n');

  } catch (err) {
    error(`Error: ${(err as Error).message}`);
    process.exit(1);
  }
}

export = initCommand;