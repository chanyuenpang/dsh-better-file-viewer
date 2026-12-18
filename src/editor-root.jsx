import {createContext,useContext} from 'react';
// A ref, rather than a global selector: every retained JSON editor owns its portals.
export const EditorRootContext=createContext(null);
export function useEditorRoot(){
  const root=useContext(EditorRootContext);
  if(!root)throw new Error('JSON editor has no instance root');
  return root;
}
