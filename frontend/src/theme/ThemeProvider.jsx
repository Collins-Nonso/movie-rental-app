import {createContext,useContext,useEffect,useLayoutEffect,useState} from 'react';
import {THEME_KEY,nextTheme,readPreference,resolveTheme,validTheme,writePreference} from './preferences.js';

const ThemeContext=createContext(null);
const mediaQuery='(prefers-color-scheme: dark)';
function storage(){
  try{return window.localStorage;}catch{return null;}
}
function systemDark(){return window.matchMedia?.(mediaQuery)?.matches===true;}

export function ThemeProvider({children}){
  const [preference,setPreference]=useState(()=>readPreference(storage()));
  const [darkSystem,setDarkSystem]=useState(systemDark);
  const theme=resolveTheme(preference,darkSystem);
  useLayoutEffect(()=>{
    document.documentElement.dataset.theme=theme;
    const meta=document.querySelector('meta[name="theme-color"]');
    if(meta)meta.content=theme==='dark'?'#101b2a':'#f4f6f9';
  },[theme]);
  useEffect(()=>{
    const media=window.matchMedia?.(mediaQuery);
    const onMedia=e=>setDarkSystem(e.matches);
    const onStorage=e=>{
      if(e.key===THEME_KEY||e.key===null){
        const value=e.key===null?null:e.newValue;
        setPreference(validTheme(value)?value:null);
      }
    };
    media?.addEventListener?.('change',onMedia);
    window.addEventListener('storage',onStorage);
    return()=>{
      media?.removeEventListener?.('change',onMedia);
      window.removeEventListener('storage',onStorage);
    };
  },[]);
  function toggle(){
    const next=nextTheme(theme);
    setPreference(next);
    writePreference(storage(),next);
  }
  return <ThemeContext.Provider value={{theme,toggle}}>{children}</ThemeContext.Provider>;
}
export function useTheme(){
  const context=useContext(ThemeContext);
  if(!context)throw new Error('ThemeProvider is missing.');
  return context;
}
