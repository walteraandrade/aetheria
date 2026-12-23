// Builds dist and either runs it in an Electron that is already on disk, or
// copies that Electron into release/aetheria-<platform>/ with the game inside.
// Nothing is downloaded and there is no npm dependency.
//
//   node tools/package-desktop.mjs [--electron <dir>] [--run]
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: { electron: { type: 'string', default: '/usr/lib/electron43' }, run: { type: 'boolean' } },
});

const source = path.resolve(values.electron);
const LAYOUTS = [
  { platform: 'linux', binary: 'electron', resources: 'resources', renamed: 'aetheria' },
  { platform: 'win32', binary: 'electron.exe', resources: 'resources', renamed: 'aetheria.exe' },
  { platform: 'darwin', binary: 'Electron.app/Contents/MacOS/Electron', resources: 'Electron.app/Contents/Resources' },
];
const layout = LAYOUTS.find((l) => existsSync(path.join(source, l.binary)));
if (!layout) throw new Error(`package-desktop: no Electron distribution at ${source} (pass --electron <dir>)`);

execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

if (values.run) {
  const { status } = spawnSync(path.join(source, layout.binary), [path.join(root, 'desktop', 'main.cjs')], { stdio: 'inherit' });
  process.exit(status ?? 1);
}

const out = path.join(root, 'release', `aetheria-${layout.platform}`);
rmSync(out, { recursive: true, force: true });
mkdirSync(path.dirname(out), { recursive: true });
cpSync(source, out, { recursive: true, verbatimSymlinks: true });

const resources = path.join(out, layout.resources);
rmSync(path.join(resources, 'default_app.asar'), { force: true });
const appDir = path.join(resources, 'app');
cpSync(path.join(root, 'desktop'), appDir, { recursive: true });
cpSync(path.join(root, 'dist'), path.join(appDir, 'dist'), { recursive: true });
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
writeFileSync(path.join(appDir, 'package.json'),
  JSON.stringify({ name: 'aetheria', productName: 'Aetheria', version, main: 'main.cjs' }, null, 2));

if (layout.renamed) renameSync(path.join(out, layout.binary), path.join(out, layout.renamed));
console.log(`package-desktop: ${out}`);
