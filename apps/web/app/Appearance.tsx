'use client';
import {useEffect,useState} from 'react';

const key='heybrighty.appearance';
const modes=['light','dark','system'];
const paths=[
 'M12 7a5 5 0 1 1 0 10 5 5 0 1 1 0-10M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 'M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z',
 'M8 2h8q2 0 2 2v16q0 2-2 2H8q-2 0-2-2V4q0-2 2-2M11 18h2',
];
export default function Appearance({en}:{en:boolean}){
  const [mode,setMode]=useState('system');
  const [failed,setFailed]=useState(false);
  function apply(value:string|null){
    const next=value && modes.includes(value)?value:'system';
    document.documentElement.dataset.mode=next;
    setMode(next);
  }
  useEffect(()=>{
    try{apply(localStorage.getItem(key));}catch{setFailed(true);}
    function sync(event:StorageEvent){if(event.key===key||event.key===null)apply(event.newValue);}
    window.addEventListener('storage',sync);
    return ()=>window.removeEventListener('storage',sync);
  },[]);
  const labels=en?['Light','Dark','System default']:['Vaalea','Tumma','Järjestelmä'];
  return <fieldset><legend>{en?'Appearance':'Ulkoasu'}</legend>
    {modes.map((value,i)=><label key={value}>
      <input type="radio" name="appearance" value={value} checked={value===mode} onChange={()=>{
        apply(value);
        try{localStorage.setItem(key,value);setFailed(false);}catch{setFailed(true);}
      }}/>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d={paths[i]}/></svg>
      {labels[i]}
    </label>)}
    {failed&&<p role="status">{en?'Appearance could not be saved.':'Asetusta ei voitu tallentaa.'}</p>}
  </fieldset>;
}
