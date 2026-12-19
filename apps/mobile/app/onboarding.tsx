import {AppearanceSettings,Mark} from '../lib/Appearance';
import {themed,useTheme} from '../lib/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useRouter} from 'expo-router';
import {Alert, ScrollView, Pressable, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {translate} from '../lib/i18n';
import {useSession} from '../lib/session';
import {apiRequest, getApiBaseUrl} from '../lib/api';

export default function Onboarding() {
  const styles=useStyles();
  const {colors}=useTheme();
  const router = useRouter();
  const {language, setLanguage, acceptToken} = useSession();
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  async function enter(path: '/auth' | '/dashboard', params?: Record<string, string>) {
    await AsyncStorage.setItem('heybrighty.onboarding.seen', 'true');
    router.replace({pathname: path, params});
  }

  async function enterDemo(role: 'customer' | 'business' | 'employee' | 'admin') {
    try {
      await apiRequest('/health', {environment:'demo', token:null});
      const session = await apiRequest<{access_token: string; refresh_token: string}>('/v1/demo/session', {
        method: 'POST',
        body: {role},
        environment: 'demo',
        token: null,
      });
      await acceptToken(session, 'demo');
      await AsyncStorage.setItem('heybrighty.onboarding.seen', 'true');
      router.replace({pathname: '/dashboard', params: {environment: 'demo'}});
    } catch {
      Alert.alert(t('exploreDemo'), t('demoUnavailable'));
    }
  }

  function exploreDemo() {
    try {
      getApiBaseUrl('demo');
      Alert.alert(t('exploreDemo'), t('demoChooseRole'), [
        {text: t('demoCustomer'), onPress: () => void enterDemo('customer')},
        {text: t('demoBusiness'), onPress: () => void enterDemo('business')},
        {text: t('cancel')},
      ]);
    } catch {
      Alert.alert(t('exploreDemo'), t('demoUnavailable'));
    }
  }

  return (
    <SafeAreaView style={{flex:1,backgroundColor:colors.background}}><ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.header}>
        <Mark size={56}/>
        <Pressable accessibilityRole="button" onPress={() => void setLanguage(language === 'fi' ? 'en' : 'fi')}>
          <Text style={styles.language}>{t('language')}</Text>
        </Pressable>
      </View>
      <Text style={styles.brand}>{t('brand')}</Text>
      <Text style={styles.tagline}>{t('tagline')}</Text>
      <Text accessibilityRole="header" style={styles.title}>{t('onboardingTitle')}</Text>
      <Text style={styles.body}>{t('onboardingBody')}</Text>
      <Text style={styles.note}>{t('verifiedData')}</Text>
      <AppearanceSettings fi={language==='fi'}/>

      <Pressable accessibilityRole="button" style={styles.primary} onPress={() => void enter('/auth', {mode: 'login'})}>
        <Text style={styles.primaryText}>{t('signIn')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => void enter('/auth', {mode: 'register'})}>
        <Text style={styles.secondaryText}>{t('createAccount')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => void enter('/auth', {mode: 'business'})}>
        <Text style={styles.secondaryText}>{t('businessAccount')}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" style={styles.guest} onPress={() => void enter('/dashboard', {guest: '1'})}>
        <Text style={styles.link}>{t('guest')}</Text>
      </Pressable>
      {__DEV__ && <>
      <Pressable accessibilityRole="button" style={styles.guest} onPress={exploreDemo}>
        <Text style={styles.link}>{t('exploreDemo')}</Text>
      </Pressable>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.guest} onPress={() => void enterDemo('employee')}><Text style={styles.link}>{language==='fi'?'Demo · Työntekijä':'Demo · Employee'}</Text></Pressable>
        <Pressable accessibilityRole="button" style={styles.guest} onPress={() => void enterDemo('admin')}><Text style={styles.link}>{language==='fi'?'Demo · Ylläpito':'Demo · Admin'}</Text></Pressable>
      </View></>}
    </ScrollView></SafeAreaView>
  );
}

const useStyles = themed(colors=>({
  screen: {width:"100%",maxWidth:540,alignSelf:"center",flexGrow: 1, backgroundColor: colors.background, padding: 24, gap: 12} as const,
  header: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'} as const,
  language: {color: colors.primary, fontWeight: '700', padding: 12} as const,
  brand: {color: colors.primary, fontSize: 23, fontWeight: '800'} as const,
  tagline: {color: colors.secondary, fontSize: 14, fontWeight: '700'} as const,
  title: {color: colors.text, fontSize: 30, lineHeight: 37, fontWeight: '800', marginTop: 16} as const,
  body: {color: colors.secondaryText, fontSize: 16, lineHeight: 24} as const,
  note: {color: colors.secondaryText, fontSize: 12, lineHeight: 18, backgroundColor: colors.elevated, borderRadius: 12, padding: 12} as const,
  primary: {backgroundColor: colors.button, borderRadius: 15, padding: 16, alignItems: 'center', marginTop: 8} as const,
  primaryText: {color: colors.onButton, fontWeight: '800', fontSize: 16} as const,
  secondary: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outline, borderRadius: 15, padding: 15, alignItems: 'center'} as const,
  secondaryText: {color: colors.text, fontWeight: '700'} as const,
  row: {flexWrap:"wrap",flexDirection: 'row', gap: 10} as const,
  provider: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, padding: 12, alignItems: 'center'} as const,
  providerText: {color: colors.text, fontWeight: '600', fontSize: 12} as const,
  guest: {minHeight:44,justifyContent:"center",alignItems: 'center', padding: 6} as const,
  link: {color: colors.primary, fontWeight: '700'} as const,
}));
