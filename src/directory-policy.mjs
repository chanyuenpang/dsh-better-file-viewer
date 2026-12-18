import {filePathKey} from './navigation.mjs';
export const FILTER_PREFERENCES_KEY='better-files.filter-exclusions.v1';
export const DEFAULT_FILTER_PREFERENCES=Object.freeze({skipDotFolders:true,excludedNames:Object.freeze(['node_modules','bower_components','dist','build','coverage','target','__pycache__','venv'])});
export function normalizeFilterPreferences(value){
  const source=Array.isArray(value?.excludedNames)?value.excludedNames:DEFAULT_FILTER_PREFERENCES.excludedNames;
  const excludedNames=[...new Set(source.filter(name=>typeof name==='string').map(name=>name.trim()).filter(name=>name&&name!=='.'&&name!=='..'&&name.length<=128&&!/[\\/]/.test(name)))].slice(0,64);
  return {skipDotFolders:typeof value?.skipDotFolders==='boolean'?value.skipDotFolders:true,excludedNames};
}
export function createDirectoryPolicy(root,preferences){
  const settings=normalizeFilterPreferences(preferences),rootKey=filePathKey(root),prefix=rootKey.endsWith('/')?rootKey:rootKey+'/',windows=/^(?:[a-z]:|\/\/)/i.test(rootKey);
  const names=new Set(settings.excludedNames.map(name=>windows?name.toLowerCase():name));
  function allows(path){
    const key=filePathKey(path);if(key===rootKey)return true;
    if(!key.startsWith(prefix))return false;
    return key.slice(prefix.length).split('/').every(name=>!(settings.skipDotFolders&&name.startsWith('.'))&&!names.has(windows?name.toLowerCase():name));
  }
  return Object.freeze({allows,settings});
}
