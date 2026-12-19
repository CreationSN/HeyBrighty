import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Splash from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import {useEffect,useRef,useState,PropsWithChildren} from 'react';
import {Image,Pressable,Text,View,useColorScheme,TextInput,TextInputProps} from 'react-native';
import Svg,{Circle,Path,Rect} from 'react-native-svg';
import tokens from '../../theme.json';
import {Mode,modes,readMode,storageKey,ThemeContext,useTheme} from './theme';

void Splash.preventAutoHideAsync().catch(()=>{});

export function AppearanceProvider({children}:PropsWithChildren){
  const system=useColorScheme();
  const [mode,setMode]=useState<Mode>('system');
  const [ready,setReady]=useState(false);
  const [saveFailed,setFailed]=useState(false);
  const writes=useRef(Promise.resolve());
  useEffect(()=>{
    let active=true;
    readMode().then(value=>{if(active)setMode(value);})
      .catch(()=>{if(active)setFailed(true);})
      .finally(()=>{if(active)setReady(true);});
    return ()=>{active=false;};
  },[]);
  const dark=mode==='system'?system==='dark':mode==='dark';
  const colors=dark?tokens.dark:tokens.light;
  useEffect(()=>{
    if(ready)void SystemUI.setBackgroundColorAsync(colors.background).catch(()=>{});
  },[ready,colors]);
  function change(value:Mode){
    setMode(value);
    writes.current=writes.current.then(()=>AsyncStorage.setItem(storageKey,value))
      .then(()=>setFailed(false)).catch(()=>setFailed(true));
  }
  if(!ready)return null;
  return <ThemeContext.Provider value={{mode,dark,colors,change,saveFailed}}>
    <View style={{flex:1,backgroundColor:colors.background}} onLayout={()=>void Splash.hideAsync().catch(()=>{})}>
      {children}
    </View>
  </ThemeContext.Provider>;
}

export function Field(props:TextInputProps){
  const {colors,dark}=useTheme();
  return <TextInput keyboardAppearance={dark?'dark':'light'} selectionColor={colors.primary}
    placeholderTextColor={colors.muted} {...props}/>;
}

export function Mark({size=44}:{size?:number}){
  return <Image accessible={false} source={require('../assets/icon.png')}
    style={{width:size,height:size,borderRadius:size*.27}}/>;
}

function Symbol({mode,color}:{mode:Mode;color:string}){
  return <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
    {mode==='light'?<><Circle cx="12" cy="12" r="4"/><Path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>
     :mode==='dark'?<Path d="M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10Z"/>
     :<><Rect x="5.5" y="2" width="13" height="20" rx="3"/><Path d="M11 18.5h2"/></>}
  </Svg>;
}

export function AppearanceSettings({fi}:{fi:boolean}){
  const {mode,change,colors,saveFailed}=useTheme();
  const labels=fi?['Vaalea','Tumma','Järjestelmä']:['Light','Dark','System default'];
  const heading=fi?'Ulkoasu':'Appearance';
  return <View style={{gap:10}}>
    <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:16,color:colors.text}}>{heading}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={heading} style={{flexDirection:'row',gap:6,flexWrap:'wrap'}}>
      {modes.map((value,i)=>{
        const checked=value===mode;
        const ink=checked?colors.primary:colors.secondaryText;
        return <Pressable key={value} accessibilityRole="radio" accessibilityState={{checked}}
          accessibilityLabel={labels[i]} onPress={()=>change(value)}
          style={({pressed})=>({flex:1,minWidth:82,borderRadius:16,borderWidth:checked?2:1,
            borderColor:checked?colors.primary:colors.outline,alignItems:'center',justifyContent:'center',
            backgroundColor:checked||pressed?colors.elevated:colors.surface,paddingVertical:checked?10:11,gap:6})}>
          <Symbol mode={value} color={ink}/>
          <Text style={{fontSize:13,fontWeight:'600',textAlign:'center',color:ink}}>{labels[i]}</Text>
          {checked && <Text accessible={false} style={{position:'absolute',right:5,top:2,color:ink}}>✓</Text>}
        </Pressable>;
      })}
    </View>
    {saveFailed && <Text accessibilityRole="alert" style={{color:colors.error}}>{fi?'Asetusta ei voitu tallentaa.':'Appearance could not be saved.'}</Text>}
  </View>;
}
