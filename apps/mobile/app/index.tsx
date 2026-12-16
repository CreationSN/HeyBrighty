import {useEffect,useState} from 'react';
import {Platform,Text,ScrollView,Button,View,TextInput} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';

const api = process.env.EXPO_PUBLIC_API_URL ??
  (Platform.OS === 'android' ? 'http://10.0.2.2:8000' : 'http://localhost:8000');
type Venue = {slug:string; name:string; city:string; description:string};

export default function Directory(){
  const [fi, language] = useState(true);
  const [query, search] = useState('');
  const [attempt, retry] = useState(0);
  const [data, update] = useState<Venue[] | 'error' | null>(null);
  useEffect(()=>{
    const controller = new AbortController();
    update(null);
    const timer = setTimeout(()=>controller.abort(),8000);
    let active = true;
    fetch(api+'/v1/discover?lang='+(fi?'fi':'en'), {signal:controller.signal})
      .then(async r=>{if(!r.ok) throw Error(); return r.json()})
      .then(rows=>{if(active) update(rows)})
      .catch(()=>{if(active) update('error')})
      .finally(()=>clearTimeout(timer));
    return ()=>{active=false; clearTimeout(timer); controller.abort()};
  },[fi,attempt]);
  const rows = Array.isArray(data) ? data.filter(v=>(v.name+' '+v.city).toLowerCase().includes(query.trim().toLowerCase())) : [];
  const label = fi?'Hae kahvilaa tai kaupunkia':'Search café or city';
  return <SafeAreaView style={{flex:1,backgroundColor:'#F7F8FC'}}>
    <ScrollView contentContainerStyle={{padding:24,gap:18}}>
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap'}}>
        <Text style={{fontWeight:'800',color:'#5145E5',fontSize:21}}>HeyBrighty</Text>
        <Button color="#5145E5" title={fi?'English':'Suomi'} onPress={()=>language(!fi)}/>
      </View>
      <Text accessibilityRole="header" style={{fontSize:32,lineHeight:40,fontWeight:'800',color:'#101322'}}>{fi?'Kuopion kahvilat':'Kuopio cafés'}</Text>
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor="#56576A" style={{backgroundColor:'white',color:'#101322',padding:16,borderRadius:14}} value={query} onChangeText={search}/>
      {data==='error'? <><Text>{fi?'Yhteys epäonnistui':'Connection failed'}</Text><Button title={fi?'Yritä uudelleen':'Retry'} onPress={()=>retry(attempt+1)}/></>:
        !data?<Text>{fi?'Ladataan…':'Loading…'}</Text>:!rows.length?<Text>{fi?'Ei tuloksia':'No results'}</Text>:
        rows.map(v=><View key={v.slug} style={{padding:20,borderRadius:18,backgroundColor:'white',gap:8,borderLeftWidth:5,borderColor:'#20D9A1'}}>
          <Text style={{fontSize:22,fontWeight:'800'}}>{v.name}</Text>
          <Text>{v.city} · {v.description}</Text>
        </View>)}
    </ScrollView>
  </SafeAreaView>
}
