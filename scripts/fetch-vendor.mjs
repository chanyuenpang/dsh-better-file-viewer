import { mkdir, mkdtemp, writeFile, readFile, rename, access, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
export const version = '0.4.0-rc.1';
export const packages = {
  'dsh-client-ui-primitives': 'sha512-fKZwl2C+Cc0oigrO0iN5xOP0NcRfneGpQzSXj+CdBDvGXS5CMkHxL4m69YfukWKhZxrFGz2yRisbkBJD4si51w==',
  'dsh-client-store': 'sha512-l7RRI86Q/TSTo3kNZ7QzR6CZqO6ZXU5cYls2HddKCz8/+/52k7aRxiAVHyowyPOeeA4UgLcxWYFgLoflD2YFig==',
  'dsh-client-ui-sidebar-documentpreview': 'sha512-SftRG3WzfXCGAsSRAf0gHz31M7voTf0rq8CcTzEOAVnm15JGzFMt8RbqWa/7IJnvpDIi4/+v1XlUfUQ35alrfA=='
};
for (const [name, integrity] of Object.entries(packages)) {
  const dir = path.join(root, 'vendor', 'dsh', name);
  const target = path.resolve(dir, 'package');
  // Exact allowlisted destinations only; retain the previous snapshot in .build.
  if (target !== path.join(root, 'vendor', 'dsh', name, 'package') || !/^dsh-client-(?:store|ui-primitives|ui-sidebar-documentpreview)$/.test(name)) throw new Error('Unexpected vendor destination');
  await mkdir(dir, { recursive: true });
  await mkdir(path.join(root, '.build'), { recursive: true });
  const stage = await mkdtemp(path.join(root, '.build', 'vendor-stage-'));
  const response = await fetch('https://registry.npmjs.org/@deepseek-ai/' + name + '/-/' + name + '-' + version + '.tgz');
  if (!response.ok) throw new Error('Download ' + name + ': ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if ('sha512-' + createHash('sha512').update(bytes).digest('base64') !== integrity) throw new Error('Integrity mismatch: ' + name);
  const archive = path.join(stage, 'upstream.tgz');
  await writeFile(archive, bytes);
  const result = spawnSync('tar', ['-xzf', archive, '-C', stage], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Extract ' + name + ': ' + result.status);
  const manifest = JSON.parse(await readFile(path.join(stage, 'package', 'package.json'), 'utf8'));
  if (manifest.version !== version || manifest.name !== '@deepseek-ai/' + name) throw new Error('Identity mismatch: ' + name);
  let exists = false;
  try { await access(target); exists = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (exists) await rename(target, path.join(stage, 'previous-package'));
  try { await cp(path.join(stage, 'package'), target, { recursive: true, force: false, errorOnExist: true }); }
  catch (error) { await rm(target, {recursive:true,force:true}); if (exists) await rename(path.join(stage, 'previous-package'), target); throw error; }
  await writeFile(path.join(dir, 'upstream.tgz'), bytes);
  console.log('Verified ' + manifest.name + '@' + manifest.version);
}
