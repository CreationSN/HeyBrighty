import {AppearanceSettings,Field} from '../lib/Appearance';
import {themed,useTheme} from '../lib/theme';
import {useLocalSearchParams, useRouter} from 'expo-router';
import {useState} from 'react';
import {ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ApiError, apiRequest} from '../lib/api';
import {translate} from '../lib/i18n';
import {useSession} from '../lib/session';

type AuthMode = 'login' | 'register' | 'business' | 'recovery';
type CodeResponse = {message: string};
type SessionResponse = {access_token: string; refresh_token: string};

export default function Auth() {
  const styles=useStyles();
  const {colors}=useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{mode?: string}>();
  const initialMode: AuthMode = params.mode === 'business' || params.mode === 'register' ? params.mode : 'login';
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [stage, setStage] = useState<'email' | 'verify'>('email');
  const [accepted,setAccepted]=useState(false);
  const registering=mode==='business'||mode==='register';
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const {language, acceptToken} = useSession();
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);

  async function sendCode() {
    setError('');
    setMessage('');
    setWorking(true);
    try {
      const path = mode === 'register' || mode === 'business'
        ? '/v1/auth/register'
        : mode === 'recovery'
          ? '/v1/auth/recovery'
          : '/v1/auth/login';
      const result = await apiRequest<CodeResponse>(path, {
        method: 'POST',
        body: {email: email.trim()},
        token: null,
      });
      setStage('verify');
      setMessage(result.message || t('sendCode'));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    } finally {
      setWorking(false);
    }
  }

  async function verifyCode() {
    setError('');
    setWorking(true);
    try {
      const result = await apiRequest<SessionResponse>('/v1/auth/verify', {
        method: 'POST',
        body: {email: email.trim(), code: code.trim(), accepted_policy:registering && accepted?'pilot-1':undefined},
        token: null,
      });
      await acceptToken(result);
      if (mode === 'business') router.replace('/business-setup');
      else router.replace('/dashboard');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    } finally {
      setWorking(false);
    }
  }

  const disabled0 = working || (registering&&!accepted) || !email.includes('@');
  const disabled1 = working || code.length !== 6;
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Pressable accessibilityRole="button" onPress={() => stage === 'verify' ? setStage('email') : router.replace('/onboarding')}>
            <Text style={styles.back}>‹  {stage === 'verify' ? t('changeEmail') : 'HeyBrighty'}</Text>
          </Pressable>
          <Text style={styles.brand}>{t('brand')}</Text>
          <Text accessibilityRole="header" style={styles.title}>
            {stage === 'verify' ? t('verify') : mode === 'business' ? t('businessAccount') : mode === 'register' ? t('createAccount') : t('signIn')}
          </Text>
          <Text style={styles.body}>{t('passwordless')}</Text>
          <AppearanceSettings fi={language==='fi'}/>
          {stage === 'email' ? (
            <>
              <Text style={styles.label}>{t('email')}</Text>
              <Field
                accessibilityLabel={t('email')}
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.fi"
                style={styles.input}
              />
              {registering && <>
                <Text style={styles.caption}>{language==='fi'?'Pilotin ehdot ja tietosuoja · Käytä omaa sähköpostiasi ja kirjaa vain oikeita ostoksia. Tallennamme sähköpostin, profiilin, tapahtumat ja Brighty-viestit palvelua varten. Markkinointi on vapaaehtoista. Voit viedä tietosi ja pyytää poistoa profiilista.':'Pilot terms and privacy · Use your own email and record genuine purchases only. We store your email, profile, transactions and Brighty messages to provide the service. Marketing is optional. Export data or request deletion in Profile.'}</Text>
                <Pressable accessibilityRole="checkbox" accessibilityState={{checked:accepted}} onPress={()=>setAccepted(!accepted)}>
                  <Text style={styles.link}>{accepted?'☑':'☐'} {language==='fi'?'Hyväksyn ehdot ja olen lukenut tietosuojatiedot':'I agree to the terms and have read the privacy notice'}</Text>
                </Pressable>
              </>}
              <Pressable accessibilityRole="button" disabled={disabled0} accessibilityState={{disabled:disabled0}} onPress={() => void sendCode()} style={[styles.primary, disabled0 && styles.disabled]}>
                {working ? <ActivityIndicator color={colors.disabledText} /> : <Text style={[styles.primaryText,disabled0 && styles.disabledText]}>{t('sendCode')}</Text>}
              </Pressable>
              {mode !== 'recovery' && (
                <Pressable accessibilityRole="button" onPress={() => {setMode('recovery'); setError(''); setMessage('');}}>
                  <Text style={styles.link}>{t('forgotPassword')}</Text>
                </Pressable>
              )}
              {mode === 'recovery' && (
                <Text style={styles.caption}>{t('passwordless')}</Text>
              )}
            </>
          ) : (
            <>
              <Text style={styles.body}>{email}</Text>
              <Field
                accessibilityLabel={t('code')}
                autoComplete="one-time-code"
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={value => setCode(value.replace(/\D/g, ''))}
                placeholder="000000"
                style={[styles.input, styles.code]}
              />
              <Pressable accessibilityRole="button" disabled={disabled1} accessibilityState={{disabled:disabled1}} onPress={() => void verifyCode()} style={[styles.primary, disabled1 && styles.disabled]}>
                {working ? <ActivityIndicator color={colors.disabledText} /> : <Text style={[styles.primaryText,disabled1 && styles.disabledText]}>{t('verify')}</Text>}
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => {setStage('email'); setCode('');}}>
                <Text style={styles.link}>{t('changeEmail')}</Text>
              </Pressable>
            </>
          )}
          {message ? <Text accessibilityLiveRegion="polite" style={styles.success}>{message}</Text> : null}
          {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = themed(colors=>({
  screen: {flex: 1, backgroundColor: colors.background} as const,
  fill: {flex: 1} as const,
  content: {width:"100%",maxWidth:560,alignSelf:"center",flexGrow: 1, padding: 24, gap: 18} as const,
  back: {color: colors.primary, fontWeight: '700', paddingVertical: 8} as const,
  brand: {color: colors.primary, fontSize: 22, fontWeight: '800'} as const,
  title: {color: colors.text, fontSize: 28, lineHeight: 35, fontWeight: '800', marginTop: 16} as const,
  label: {color: colors.text, fontWeight: '700', marginBottom: -10} as const,
  body: {color: colors.secondaryText, fontSize: 15, lineHeight: 22} as const,
  caption: {color: colors.secondaryText, fontSize: 13, lineHeight: 19} as const,
  input: {backgroundColor: colors.input, color: colors.text, borderWidth: 1, borderColor: colors.outline, borderRadius: 14, padding: 16, fontSize: 16} as const,
  code: {fontSize: 24, letterSpacing: 8, textAlign: 'center'} as const,
  primary: {backgroundColor: colors.button, borderRadius: 15, padding: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center'} as const,
  disabledText:{color:colors.disabledText},
  disabled: {backgroundColor:colors.disabled} as const,
  primaryText: {color: colors.onButton, fontWeight: '800', fontSize: 16} as const,
  link: {color: colors.primary, fontWeight: '700', textAlign: 'center', padding: 12} as const,
  success: {color: colors.success, backgroundColor: colors.surface, padding: 12, borderRadius: 12} as const,
  error: {color: colors.error, backgroundColor: colors.surface, padding: 12, borderRadius: 12} as const,
}));
