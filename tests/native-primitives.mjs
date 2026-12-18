import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {buildPrimitivesFork} from '../scripts/primitives-fork.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
// The 0.3.0 primitives npm artifact is a ModuleLoader chunk; rebuild the
// pinned subset (with the file-link collector) from the shipped TypeScript source.
const fork=await buildPrimitivesFork({names:['MarkdownText','FileTypeIcon','classifyFileType'],withCollector:true,platform:'node',cssLoader:'empty',outfile:root+'/.build/test-native-primitives.js'});
const module={exports:{}};new Function('require','module','exports',fork.code)(createRequire(import.meta.url),module,module.exports);
export const native=module.exports;
export const source=fork.source;
