import AsyncStorage from '@react-native-async-storage/async-storage';
import {createContext, useContext} from 'react';
import tokens from '../../theme.json';

export type Mode='light'|'dark'|'system';
export type Colors=typeof tokens.light;
export const modes:Mode[]=['light','dark','system'];
export const storageKey='heybrighty.appearance';
export const ThemeContext=createContext<{
  mode:Mode; dark:boolean; colors:Colors; change:(value:Mode)=>void; saveFailed:boolean;
} | null>(null);
export function useTheme(){
  const theme=useContext(ThemeContext);
  if(!theme) throw Error('Missing appearance provider');
  return theme;
}
export async function readMode():Promise<Mode>{
  const saved=await AsyncStorage.getItem(storageKey);
  return modes.find(m=>m===saved)??'system';
}
export function themed<T>(make:(colors:Colors)=>T){
  const light=make(tokens.light),dark=make(tokens.dark);
  return function useStyles(){return useTheme().dark?dark:light;};
}
