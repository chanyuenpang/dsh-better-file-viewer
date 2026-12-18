// Directory metadata wins over filename extensions. File classification belongs
// to the integrity-pinned official rc3 primitives, not a second extension table.
export function fileIconProps(path,type='file'){
  if(type==='directory')return {kind:'folder'};
  if(type!=='file')return {kind:'other'};
  return {path:String(path||'')};
}
