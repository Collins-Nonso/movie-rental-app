import {Moon,Sun} from 'lucide-react';
import {useTheme} from '../theme/ThemeProvider.jsx';

export default function ThemeToggle({showLabel=false}){
  const {theme,toggle}=useTheme();
  const dark=theme==='dark';
  const label=dark?'Switch to light mode':'Switch to dark mode';
  const Icon=dark?Sun:Moon;
  return <button type="button" className={'theme-toggle'+(showLabel?' theme-toggle-labelled':'')} onClick={toggle} aria-label={label} title={label}>
    <Icon size={19} strokeWidth={1.8} aria-hidden="true"/>
    {showLabel&&<span>{dark?'Light mode':'Dark mode'}</span>}
  </button>;
}
