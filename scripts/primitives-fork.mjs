import { build as esbuild } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exposeNativeLinkCollector } from './native-link-collector.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
// Since 0.3.0 the npm artifact of dsh-client-ui-primitives ships lib/client.js as
// a ModuleLoader chunk whose client.rolldown-runtime/typescript/shellscript/json
// chunks are not in the tarball, so it cannot be rebundled or evaluated offline.
// The package still ships its TypeScript source; rebuild the fork's isolated
// subset from that source, exactly as the Host repository build does.
export const PRIMITIVES_ENTRY = path.join(root, 'vendor/dsh/dsh-client-ui-primitives/package/src/client/index.ts').replaceAll('\\', '/');
export const STORE = path.join(root, 'vendor/dsh/dsh-client-store/package/lib/index.js').replaceAll('\\', '/');
export function outputOf(result, extension) { return result.outputFiles.find(f => f.path.endsWith(extension))?.text || ''; }
export async function buildPrimitivesFork({ names, withCollector = false, platform = 'browser', cssLoader, outfile }) {
  const subset = [...new Set(names.filter(name => name !== 'collectNativeFileLinks'))];
  if (!subset.length) return { code: '', css: '' };
  const base = {
    absWorkingDir: root, bundle: true, platform, target: ['chrome120'], write: false, minify: false, legalComments: 'inline', metafile: true, jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    loader: { '.module.css': cssLoader || 'local-css', '.css': cssLoader || 'css', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
    alias: { '@deepseek-ai/dsh-client-store': STORE }, logLevel: 'warning',
  };
  // Stage one: one ESM file holding the requested exports and the module
  // internals their graphs pull in, so the collector can close over them.
  const source = await esbuild({
    ...base, format: 'esm',
    stdin: { contents: `export {${subset.join(',')}} from ${JSON.stringify(PRIMITIVES_ENTRY)};`, resolveDir: root, sourcefile: 'primitives-fork-source.js' },
    outfile: (outfile || path.join(root, '.build/primitives-fork.js')).replaceAll('\\', '/'),
  });
  const withLinks = withCollector ? exposeNativeLinkCollector(outputOf(source, '.js')) : outputOf(source, '.js');
  // Stage two: the same browser CJS shape the rc5 lib had, collector included.
  const final = await esbuild({
    ...base, format: 'cjs',
    stdin: { contents: withLinks, resolveDir: root, sourcefile: 'primitives-fork.js' },
    outfile: (outfile || path.join(root, '.build/primitives-fork.js')).replaceAll('\\', '/'),
  });
  return { code: outputOf(final, '.js'), css: outputOf(source, '.css'), source: withLinks, inputs: Object.keys((source.metafile || {}).inputs || {}) };
}
