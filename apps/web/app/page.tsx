type Venue = {slug:string;name:string;city:string;description:string};
export const dynamic = 'force-dynamic';
export default async function Page({searchParams}:{searchParams:Promise<{lang?:string;q?:string}>}){
  const {lang,q=''} = await searchParams;
  const en = lang==='en';
  const params = new URLSearchParams({lang:en?'en':'fi',q});
  const rows:Venue[]|null = await fetch((process.env.API_URL??'http://127.0.0.1:8000')+'/v1/discover?'+params,{signal:AbortSignal.timeout(5000)})
    .then(r=>r.ok?r.json():null).catch(()=>null);
  const label=en?'Search café or city':'Hae kahvilaa tai kaupunkia';
  return <main lang={en?'en':'fi'} style={{maxWidth:680,margin:'8vh auto',padding:20}}>
    <a style={{float:'right'}} href={en?'/?lang=fi':'/?lang=en'}>{en?'Suomi':'English'}</a>
    <strong style={{color:'#5145E5',fontSize:22}}>HeyBrighty</strong>
    <h1>{en?'Kuopio cafés':'Kuopion kahvilat'}</h1>
    <form style={{display:'flex',gap:8}}>
      <input type="hidden" name="lang" value={en?'en':'fi'}/>
      <input style={{flex:1,minWidth:0,padding:14}} aria-label={label} placeholder={label} name="q" maxLength={80} defaultValue={q}/>
      <button style={{background:'#5145E5',color:'white',padding:14,border:0,borderRadius:10}}>{en?'Search':'Hae'}</button>
    </form>
    {!rows?<p>{en?'Connection failed. Search again.':'Yhteys epäonnistui. Hae uudelleen.'}</p>:!rows.length?<p>{en?'No results':'Ei tuloksia'}</p>:rows.map(v=>
      <article key={v.slug} style={{background:'white',borderRadius:18,padding:22,marginTop:16,borderLeft:'5px solid #20D9A1'}}>
        <h2 style={{margin:0}}>{v.name}</h2><p>{v.city} · {v.description}</p>
      </article>)}
  </main>
}
