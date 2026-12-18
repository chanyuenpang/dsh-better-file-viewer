import vm from 'node:vm';

// The main preview module is flattened into the plugin instead of being
// registered with the Client ModuleLoader, so the ModuleLoader cannot install
// its meta stylesheets. Extract those sheets at build time and inline them.
export function previewStylesheets(source) {
  let definition;
  vm.runInNewContext(source, {
    window: { __ModuleLoader__: { load: value => { definition = value; } } },
    console,
  }, { filename: 'preview-adapted.js' });
  const sheets = definition?.meta?.()?.stylesheets;
  if (!sheets) throw new Error('Upstream preview stylesheets missing');
  const entries = Object.entries(sheets);
  if (!entries.length) throw new Error('Upstream preview stylesheets empty');
  return entries.map(([file, sheet]) => {
    const text = typeof sheet?.text === 'function' ? sheet.text({}) : undefined;
    if (typeof text !== 'string' || !text.trim()) throw new Error(`Upstream preview stylesheet is empty: ${file}`);
    return { file, text };
  });
}

export function previewCss(source) {
  return previewStylesheets(source).map(({ file, text }) => `/* ${file} */\n${text}`).join('\n');
}
