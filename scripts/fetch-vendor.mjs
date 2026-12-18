import { mkdir, mkdtemp, writeFile, readFile, rename, access, cp, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
export const version = '0.3.0-rc.4';
export const packages = {
  'dsh-client-ui-primitives': 'sha512-IcHD9a4u5rx8n3+EnO9XBoQh5kUXsojIbAu460AFESArsSgnkQwG1mwtNGrU7YLycZ+MjuPjG/SN/TRHuz6h6A==',
  'dsh-client-store': 'sha512-JcYUR61tMsUadl3f1fh8WUHhrYhDsZghhcXh6mCVTAvbVRJwIAE9ERUT65eQ0p+2auepDirQGsWa878T4MmwNQ==',
  'dsh-client-ui-sidebar-documentpreview': 'sha512-L1jAMco+aAV+lps6z02Rzudg9rUCH1+yUWSOfpV5AKTBs6UGSvdFGxR6dDA0B8XNgknRAJqbMuregDKb9+H7+A=='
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
