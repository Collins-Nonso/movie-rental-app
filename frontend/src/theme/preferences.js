export const THEME_KEY='movie-shop:theme';
export const validTheme=value=>value==='light'||value==='dark';
export const resolveTheme=(preference,systemDark=false)=>validTheme(preference)?preference:systemDark?'dark':'light';

export function readPreference(storage){
  try{
    const value=storage?.getItem(THEME_KEY);
    return validTheme(value)?value:null;
  }catch{return null;}
}
export function writePreference(storage,value){
  if(!validTheme(value))return false;
  try{
    if(!storage)return false;
    storage.setItem(THEME_KEY,value);
    return true;
  }catch{return false;}
}
export const nextTheme=value=>value==='dark'?'light':'dark';
