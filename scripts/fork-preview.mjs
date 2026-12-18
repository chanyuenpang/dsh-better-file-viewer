import { IMAGE_ZOOM } from '../src/image-tools.mjs';
import { canonicalUpstream, functionRange, moduleFactoryBody } from './upstream-source.mjs';
// Reproducible, fail-closed adaptation of the integrity-pinned upstream browser artifacts.
// The original side bar registrations are never executed by this fork.
export const PACKAGE = 'dsh-better-file-viewer';
export const UPSTREAM = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview';
export function once(source, before, after) {
  if (source.split(before).length !== 2) throw new Error(`Upstream anchor changed: ${before.slice(0, 100)}`);
  return source.replace(before, () => after);
}
export function factoryBody(source) { return moduleFactoryBody(source); }
export function namespaceFork(source) {
  let result = canonicalUpstream(source).replaceAll(UPSTREAM, PACKAGE)
    .replaceAll('sidebar.right.tab.document', 'betterFiles.document')
    .replaceAll('documentPreviews', 'betterFilesPreviews')
    .replaceAll('DocumentPreviews', 'BetterFilesPreviews')
    .replaceAll('useTabInfo', 'usePreviewInfo')
    .replaceAll('documentTabInfoFactory', 'previewInfoFactory')
    .replace(/\btabInfo:/g, 'previewInfo:')
    .replace(/\bbyTab\b/g, 'byOccurrence');
  for (const name of ['sidebarDocumentPreview', 'documentMarkdown', 'documentHtml', 'sidebarImage', 'sidebarPdf', 'sidebarOffice', 'sidebarExcel', 'sidebarCodePreview', 'sidebarSourcePreview', 'documentCode']) {
    result = result.replaceAll(`"${name}"`, `"betterFiles.${name}"`);
  }
  const classes = new Set();
  for (const match of result.matchAll(/var \w+_module_css_default = (\{[\s\S]*?\n\t\t\});/g)) {
    for (const entry of match[1].matchAll(/"[^"]+": "([^"]+)"/g)) for (const cls of entry[1].split(' ')) classes.add(cls);
  }
  // Prefix both CSS rules and their JS mapping, rather than relying on upstream hash uniqueness.
  for (const cls of [...classes].sort((a, b) => b.length - a.length)) {
    const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    result = result.replace(new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'g'), `bfv-${cls}`);
  }
  return result;
}
export function wireImageZoom(source){
  let result=once(source,
    '\t\t\t\tonPreference: setPreference,\n\t\t\t\tlabels,\n\t\t\t\tsignal: tab.signal,',
    '\t\t\t\tbindZoomCommands: tab.actions.bindCommands,\n\t\t\t\tonPreference: setPreference,\n\t\t\t\tlabels,\n\t\t\t\tsignal: tab.signal,');
  result=once(result,
    'function LoadedImage({\n',
    'function LoadedImage({\n\t\t\tbindZoomCommands,\n');
  result=once(result,'intrinsicWidth: width,\n\t\t\t\thorizontalInset: 24,','intrinsicWidth: width,\n\t\t\t\tbindZoomCommands,\n\t\t\t\thorizontalInset: 24,');
  const wheel='showZoom(zoomRef.current * Math.exp(-delta * 0.01), event.clientX, event.clientY);';
  result=once(result,wheel,`if (delta > 0 && zoomRef.current <= _deepseek_ai_dsh_client_ui_primitives_client.DOCUMENT_ZOOM.minimum || delta < 0 && zoomRef.current >= _deepseek_ai_dsh_client_ui_primitives_client.DOCUMENT_ZOOM.maximum) { scheduleControlsHide(); return; }\n\t\t\t\t\t${wheel}`);
  const fit='\t\t\tconst fitWidth = (0, react.useCallback)(() => {';
  result=once(result,fit,`\t\t\t(0, react.useEffect)(() => {
    if (!props.bindZoomCommands || props.intrinsicWidth === void 0) return;
    return props.bindZoomCommands({
      "${IMAGE_ZOOM.in}": () => { if (zoomRef.current < _deepseek_ai_dsh_client_ui_primitives_client.DOCUMENT_ZOOM.maximum) setZoom(zoomRef.current * 1.25); },
      "${IMAGE_ZOOM.out}": () => { if (zoomRef.current > _deepseek_ai_dsh_client_ui_primitives_client.DOCUMENT_ZOOM.minimum) setZoom(zoomRef.current / 1.25); },
      "${IMAGE_ZOOM.value}": () => zoomRef.current
    });
  }, [props.bindZoomCommands, props.intrinsicWidth, setZoom]);\n${fit}`);
  return result;
}
export function adaptPreview(source) {
  let result = wireImageZoom(namespaceFork(source));
  result = once(result, 'const inject = ["slots", "locale", "sidebarRightTabs", ', 'const inject = ["slots", "locale", ');
  result = once(result, '\t\t\tctx.effect(() => ctx.sidebarRightTabs.register(textDefinition()), "ui-sidebar-documentpreview: text type");\n', '');
  // 0.3.0 moves the preview configuration into the loader-synced `apply`
  // parameter as one ref per volatile field. The fork runs outside the
  // official row, so read the official activation's refs when it is mounted
  // and fall back to the same defaults otherwise.
  result = once(result, 'function apply(ctx, config) {', `function apply(ctx) {
			const linked = ctx.config?.resolveConfigByPackage?.(${JSON.stringify(UPSTREAM)});
			const fallback = value => ({ get: () => value, subscribe: () => () => {} });
			const config = {
				office: linked?.office ?? fallback(void 0),
				excel: linked?.excel ?? fallback(void 0),
				newFilePreview: linked?.newFilePreview ?? fallback(false)
			};`);
  result = once(result,
    'ctx.effect(() => ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({\n\t\t\t\tname: "sidebar.right.pane.tab",\n\t\t\t\tkey: TEXTPREVIEW_ID,',
    'ctx.effect(() => ctx.slots.registerFactory({\n\t\t\t\tname: "betterFiles.preview",\n\t\t\t\tscope: "session",');
  result = once(result, '}, TextPreview)), "ui-sidebar-documentpreview: text body");', '}, TextPreview), "better-files: isolated preview factory");');
  const title = /\t\t\tctx\.effect\(\(\) => ctx\.slots\.inject\("sidebar\.right\.pane\.tab\.title",[\s\S]*?\}, TextTitle\)\), "ui-sidebar-documentpreview: text title"\);\n/;
  if (!title.test(result)) throw new Error('Upstream title registration changed');
  result = result.replace(title, '');
  // 0.3.0 adds a compaction-summary sidebar type; the fork never registers sidebar types.
  const summary = /\t\t\tconst summaryId = "dsh-better-file-viewer\/compaction";[\s\S]*?"ui-sidebar-documentpreview: summary title"\);\n/;
  if (!summary.test(result)) throw new Error('Upstream compaction summary registration changed');
  result = result.replace(summary, '');
  // 0.3.0 registers the "new file preview" General Settings row. The official
  // document preview plugin is still mounted and owns that row, so keeping the
  // fork's copy throws on the shared list-slot id. The fork's source preview
  // stays gated by its own store rather than duplicating the setting.
  const setting = /\t\t\tctx\.effect\(\(\) => ctx\.configForms\.whileServed\(\[SETTINGS_ENTRY\],[\s\S]*?"ui-sidebar-documentpreview: new file preview setting"\);\n/;
  if (!setting.test(result)) throw new Error('Upstream new-file-preview settings registration changed');
  result = result.replace(setting, '');
  // 0.3.0 asks the official sidebar registry whether the files page exists. The
  // fork's own host application always registers that page, so report it directly.
  result = once(result,
    'directoryPreviews: {\n\t\t\t\t\tgetSnapshot: () => ctx.sidebarRightTabs.get(FILES_PAGE_KIND) !== void 0,\n\t\t\t\t\tsubscribe: listener => ctx.sidebarRightTabs.subscribe(listener)\n\t\t\t\t}',
    'directoryPreviews: {\n\t\t\t\t\tgetSnapshot: () => true,\n\t\t\t\t\tsubscribe: () => () => {}\n\t\t\t\t}');
  const {start,end} = functionRange(result,'PreviewFrame');
  result = result.slice(0, start) + `\t\tfunction PreviewFrame({ path, pathTrigger, banner, tools, handoff, children, ...data }) {
    const { usePreviewInfo: _info, renderFactorySlot: _factory, ...attributes } = data;
    return react.createElement('div', { className: TextPreview_module_css_default.preview, ...attributes },
      banner,
      react.createElement('div', { className: TextPreview_module_css_default.header },
        react.createElement(_deepseek_ai_dsh_client_ui_primitives_client.PathLabel, {path, className: TextPreview_module_css_default.path, ...pathTrigger}), tools, handoff),
      react.createElement('div', { className: TextPreview_module_css_default.content }, children));
  }` + result.slice(end);
  result = result.replace('\t\t\t\t\t\tpaneId: panel.id,\n', '');
  // Keep the fork's own instance contract explicit; it never consumes a Sidebar tab record.
  result = result.replace(/\bbyTab\b/g, 'byOccurrence');
  if (/ctx\.sidebarRight|name: "sidebar\.|ctx\.documentPreviews/.test(result)) throw new Error('Forbidden upstream side bar mutation survived adaptation');
  return result.replace(/\btab\b/g, 'occurrence');
}
