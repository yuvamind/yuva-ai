import fs from 'fs';
import path from 'path';
import os from 'os';
import {
  bundledConfigAssets,
  missingConfigAssets,
  installConfigAssets,
  ASSET_DIRS,
} from '../lib/config-assets';

/* The real package template, so these tests fail if a standard the agent
 * prompts name by path is ever dropped from the shipped package. */
const TEMPLATE = path.resolve('template');

/* The files the design chain instructs the model to read. They are referenced
 * as literal paths inside prompt text, so nothing resolves them at runtime --
 * if they are not on disk the instruction points at nothing. */
const PROMPTED_PATHS = [
  '.yuva/standards/designsystem.md',
  '.yuva/standards/componentcontracts.md',
  '.yuva/standards/frontendstandards.md',
  '.yuva/templates/component-contract.md',
  '.yuva/templates/design-contract.json',
  '.yuva/templates/tokens.css',
];

describe('config assets', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'yuva-assets-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('ships every file the agent prompts name by path', () => {
    const rels = bundledConfigAssets(tmpDir, TEMPLATE).map(a => a.rel);
    for (const expected of PROMPTED_PATHS) {
      expect(rels).toContain(expected);
    }
  });

  it('covers only standards and templates, never prompts', () => {
    const dirs = new Set(bundledConfigAssets(tmpDir, TEMPLATE).map(a => a.rel.split('/')[1]));
    expect([...dirs].sort()).toEqual([...ASSET_DIRS].sort());
    // Prompts resolve from the package at `agent show` time; copying them
    // would freeze sixteen files at install time for no benefit.
    expect([...dirs]).not.toContain('prompts');
  });

  it('reports everything missing in an uninitialized project', () => {
    const missing = missingConfigAssets(tmpDir, TEMPLATE);
    for (const expected of PROMPTED_PATHS) {
      expect(missing).toContain(expected);
    }
  });

  it('installs the assets and then reports nothing missing', () => {
    const written = installConfigAssets(tmpDir, TEMPLATE);
    expect(written.length).toBeGreaterThan(0);

    for (const expected of PROMPTED_PATHS) {
      expect(fs.existsSync(path.join(tmpDir, expected))).toBe(true);
    }
    expect(missingConfigAssets(tmpDir, TEMPLATE)).toEqual([]);
  });

  it('copies real content, not empty files', () => {
    installConfigAssets(tmpDir, TEMPLATE);
    const designSystem = fs.readFileSync(
      path.join(tmpDir, '.yuva/standards/designsystem.md'), 'utf8');
    expect(designSystem.trim().length).toBeGreaterThan(100);
  });

  it('leaves a locally edited file alone', () => {
    installConfigAssets(tmpDir, TEMPLATE);
    const target = path.join(tmpDir, '.yuva/standards/designsystem.md');
    fs.writeFileSync(target, '# our house rules\n');

    const second = installConfigAssets(tmpDir, TEMPLATE);

    expect(second).toEqual([]);
    expect(fs.readFileSync(target, 'utf8')).toBe('# our house rules\n');
  });

  it('overwrites a locally edited file only when forced', () => {
    installConfigAssets(tmpDir, TEMPLATE);
    const target = path.join(tmpDir, '.yuva/standards/designsystem.md');
    fs.writeFileSync(target, '# our house rules\n');

    installConfigAssets(tmpDir, TEMPLATE, { force: true });

    expect(fs.readFileSync(target, 'utf8')).not.toBe('# our house rules\n');
  });

  it('installs only what is missing when some assets already exist', () => {
    const all = installConfigAssets(tmpDir, TEMPLATE);
    fs.rmSync(path.join(tmpDir, '.yuva/templates/tokens.css'));

    const second = installConfigAssets(tmpDir, TEMPLATE);

    expect(second).toEqual(['.yuva/templates/tokens.css']);
    expect(all.length).toBeGreaterThan(second.length);
  });

  it('counts a legacy .aiautomations layout as present, so upgrade is the fix', () => {
    for (const asset of bundledConfigAssets(tmpDir, TEMPLATE)) {
      const legacy = path.join(tmpDir, asset.rel.replace('.yuva/', '.aiautomations/'));
      fs.mkdirSync(path.dirname(legacy), { recursive: true });
      fs.writeFileSync(legacy, 'legacy\n');
    }
    expect(missingConfigAssets(tmpDir, TEMPLATE)).toEqual([]);
  });

  it('degrades to nothing rather than throwing on a damaged install', () => {
    const notATemplate = path.join(tmpDir, 'no-such-template');
    expect(bundledConfigAssets(tmpDir, notATemplate)).toEqual([]);
    expect(installConfigAssets(tmpDir, notATemplate)).toEqual([]);
    expect(missingConfigAssets(tmpDir, notATemplate)).toEqual([]);
  });
});
