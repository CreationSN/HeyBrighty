import {AppearanceProvider} from '../lib/Appearance';
import {useTheme} from '../lib/theme';
import {Stack,ThemeProvider,DarkTheme,DefaultTheme} from 'expo-router';
import {StatusBar} from 'expo-status-bar';
import {SessionProvider} from '../lib/session';

export default function Layout() {
  return <AppearanceProvider><Routes/></AppearanceProvider>;
}

function Routes(){
  const {dark,colors}=useTheme();
  const base=dark?DarkTheme:DefaultTheme;
  const navigation={...base,colors:{...base.colors,background:colors.background,card:colors.surface,
    primary:colors.primary,text:colors.text,border:colors.border,notification:colors.error}};
  return (
    <ThemeProvider value={navigation}><SessionProvider>
      <StatusBar style={dark?'light':'dark'} />
      <Stack screenOptions={{contentStyle:{backgroundColor:colors.background}, headerShown: false, animation: 'fade'}}>
        <Stack.Screen name="index" />
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="auth" />
        <Stack.Screen name="business-setup" />
        <Stack.Screen name="dashboard" />
      </Stack>
    </SessionProvider></ThemeProvider>
  );
}
