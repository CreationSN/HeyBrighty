import tokens from '../../theme.json';
import './theme.css';

function vars(colors:typeof tokens.light){
  return Object.entries(colors).map(([key,value])=>'--'+key+':'+value).join(';');
}
const light='color-scheme:light;'+vars(tokens.light);
const dark='color-scheme:dark;'+vars(tokens.dark);
const css=':root{'+light+'}:root[data-mode=dark]{'+dark+'}@media(prefers-color-scheme:dark){:root:not([data-mode=light]){'+dark+'}}';
const init="try{const m=localStorage.getItem('heybrighty.appearance');if(m==='dark'||m==='light')document.documentElement.dataset.mode=m}catch{}";

export default function Layout({children}:{children:React.ReactNode}){
  return <html lang="fi" suppressHydrationWarning>
    <head><style>{css}</style><script dangerouslySetInnerHTML={{__html:init}}/></head>
    <body>{children}</body>
  </html>;
}
