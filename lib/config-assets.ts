/**
 * Bundled reference material that the agents are told to read BY PATH.
 *
 * The design and execution prompts instruct the AI to read
 * `.yuva/standards/designsystem.md` before writing any UI, and to start from
 * `.yuva/templates/tokens.css`. Those are literal paths inside prompt text,
 * not module imports, so nothing in this package can resolve them on the
 * model's behalf: either the files exist in the project, or the instruction
 * points at nothing and the model silently skips the read or invents the
 * standard's contents -- which is exactly the generic-UI failure the whole
 * design chain exists to prevent.
 *
 * So `init` installs them, `update` heals projects created before it did, and
 * `doctor` fails when they are missing rather than reporting all-clear.
 *
 * An existing file is never overwritten unless `force` is set. These are meant
 * to be committed and edited by the team -- shared, versioned, reviewable
 * standards are the point of `.yuva/` being a committed directory -- so an
 * update that clobbered local edits would destroy the thing it is serving.
 *
 * `prompts/` is deliberately NOT included. `yuva agent show` already falls
 * back to the packaged prompt when a project has no override, so copying
 * sixteen agent prompts into every project would add noise and freeze them at
 * install time instead of letting `npm update` move them forward.
 */

import fs from 'fs';
import path from 'path';
import * as P from './paths';

/** Config subdirectories whose bundled contents belong in every project. */
const ASSET_DIRS = ['standards', 'templates'] as const;

/** One bundled asset: where it ships, and where it belongs in a project. */
export interface ConfigAsset {
  /** Absolute path inside the installed package. */
  source: string;
  /** Absolute path this project should hold it at. */
  target: string;
  /** Project-relative, forward-slashed — what gets printed. */
  rel: string;
}

/**
 * Every bundled asset, paired with its destination.
 *
 * `templatePath` is the package's `template/` directory. Returns an empty list
 * when it is absent, so a damaged install degrades to "nothing to install"
 * rather than throwing inside `init`.
 */
export function bundledConfigAssets(targetDir: string, templatePath: string): ConfigAsset[] {
  const assets: ConfigAsset[] = [];

  for (const dir of ASSET_DIRS) {
    const sourceDir = path.join(templatePath, '.yuva', dir);
    let entries: string[];
    try {
      entries = fs.readdirSync(sourceDir);
    } catch {
      continue;
    }

    for (const name of entries) {
      const source = path.join(sourceDir, name);
      if (!fs.statSync(source).isFile()) continue;
      assets.push({
        source,
        // Writes always go to the canonical .yuva/ location, never to a legacy
        // directory, matching the rule the rest of paths.ts follows.
        target: path.join(P.configDir(targetDir), dir, name),
        rel: `.yuva/${dir}/${name}`,
      });
    }
  }

  return assets;
}

/**
 * Which bundled assets this project does not have yet.
 *
 * Detection goes through `resolveConfig`, so a project still on the legacy
 * `.aiautomations/` layout counts as having them — `yuva upgrade` is the fix
 * there, and reporting them missing would send the user to the wrong command.
 */
export function missingConfigAssets(targetDir: string, templatePath: string): string[] {
  return bundledConfigAssets(targetDir, templatePath)
    .filter(asset => {
      const rel = asset.rel.slice('.yuva/'.length).split('/');
      return !fs.existsSync(P.resolveConfig(targetDir, ...rel));
    })
    .map(asset => asset.rel);
}

export interface InstallOptions {
  /** Overwrite files that already exist. Off by default: local edits win. */
  force?: boolean;
}

/**
 * Copy the bundled assets into the project. Returns the project-relative paths
 * actually written, so callers can report a count without re-stating the list.
 */
export function installConfigAssets(
  targetDir: string,
  templatePath: string,
  { force = false }: InstallOptions = {},
): string[] {
  const written: string[] = [];

  for (const asset of bundledConfigAssets(targetDir, templatePath)) {
    if (!force && fs.existsSync(asset.target)) continue;
    fs.mkdirSync(path.dirname(asset.target), { recursive: true });
    fs.copyFileSync(asset.source, asset.target);
    written.push(asset.rel);
  }

  return written;
}

export { ASSET_DIRS };
