import {createContext,useContext} from 'react';
import {fileIconProps} from './file-types.mjs';
// Supplied by our existing self-contained official-primitives bundle, not a
// private Host runtime import or a live sidebar component.
export const FileIconContext=createContext(null);
export function FileTypeIcon({path,type='file',expanded=false}){
  const official=useContext(FileIconContext);
  if(!official)throw new Error('Official file icons are not bound');
  const props=fileIconProps(path,type),kind=props.kind??official.classifyFileType(props.path),Glyph=official.FileTypeIcon;
  return <span className="bfv-file-icon" data-kind={kind} data-expanded={type==='directory'?expanded:undefined} aria-hidden="true"><Glyph {...props} size={16}/></span>;
}
