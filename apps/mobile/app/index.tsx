import {AppearanceSettings,Mark} from '../lib/Appearance';
import {themed,useTheme} from '../lib/theme';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useRouter} from 'expo-router';
import {useEffect, useState} from 'react';
import {ActivityIndicator, Pressable, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useSession} from '../lib/session';
import {translate} from '../lib/i18n';

export default function Startup() {
  const styles=useStyles();
  const {colors}=useTheme();
  const router = useRouter();
  const {account, loading, restoreError, refreshAccount, language} = useSession();
  const [onboardingSeen, setOnboardingSeen] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem('heybrighty.onboarding.seen').then(value => setOnboardingSeen(value === 'true'));
  }, []);

  useEffect(() => {
    if (loading || onboardingSeen === null) return;
    if (restoreError) return;
    if (account) router.replace('/dashboard');
    else if (onboardingSeen) router.replace('/auth');
    else router.replace('/onboarding');
  }, [account, loading, onboardingSeen, restoreError, router]);

  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  if (restoreError) {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.brand}>{t('brand')}</Text>
        <Text style={styles.title}>{t('connectionError')}</Text>
        <AppearanceSettings fi={language==='fi'}/>
        <Text style={styles.body}>{t('retrySession')}</Text>
        <Pressable
          accessibilityRole="button"
          style={styles.button}
          onPress={() => refreshAccount().catch(() => undefined)}
        >
          <Text style={styles.buttonText}>{t('retry')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/onboarding')}>
          <Text style={styles.link}>{t('guest')}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={styles.screen}>
      <Mark size={76}/>
      <Text style={styles.brand}>{t('brand')}</Text>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.body}>{t('loading')}</Text>
    </SafeAreaView>
  );
}

const useStyles = themed(colors=>({
  screen: {flex: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 16} as const,
  brand: {color: colors.primary, fontSize: 24, fontWeight: '800'} as const,
  title: {color: colors.text, fontSize: 22, fontWeight: '800', textAlign: 'center'} as const,
  body: {color: colors.secondaryText, textAlign: 'center', lineHeight: 22} as const,
  button: {backgroundColor: colors.button, paddingHorizontal: 24, paddingVertical: 15, borderRadius: 14} as const,
  buttonText: {color: colors.onButton, fontWeight: '700'} as const,
  link: {color: colors.primary, fontWeight: '700', padding: 12} as const,
}));
