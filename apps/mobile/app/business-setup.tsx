import {Field} from '../lib/Appearance';
import {themed,useTheme} from '../lib/theme';
import {useRouter} from 'expo-router';
import {useState} from 'react';
import {ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ApiError, apiRequest} from '../lib/api';
import {translate} from '../lib/i18n';
import {useSession} from '../lib/session';

type CreatedBusiness = {id: string};

export default function BusinessSetup() {
  const styles=useStyles();
  const {colors}=useTheme();
  const router = useRouter();
  const {language, refreshAccount,environment} = useSession();
  const t = (key: Parameters<typeof translate>[1]) => translate(language, key);
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [businessId, setBusinessId] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');

  async function create() {
    setWorking(true);
    setError('');
    try {
      let id = businessId;
      if (!id) {
        const business = await apiRequest<CreatedBusiness>('/v1/businesses', {
          method: 'POST', environment,
          body: {
            name: name.trim(),
            description_fi: '',
            description_en: '',
            category: 'other',
          },
        });
        id = business.id;
        setBusinessId(id);
      }
      await apiRequest(`/v1/businesses/${id}/locations`, {
        method: 'POST', environment,
        body: {name: city.trim(), city: city.trim(), country: 'FI', time_zone: 'Europe/Helsinki'},
      });
      await refreshAccount();
      router.replace('/dashboard');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    } finally {
      setWorking(false);
    }
  }

  const disabled0 = working || !city.trim() || (!businessId && !name.trim());
  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={styles.brand}>{t('brand')}</Text>
          <Text accessibilityRole="header" style={styles.title}>{t('businessAccount')}</Text>
          <Text style={styles.body}>
            {language === 'fi'
              ? 'Luo yrityksen perustili ja ensimmäinen toimipaikka. Yrityksen omistajarooli annetaan palvelimella.'
              : 'Create the business account and its first location. The owner role is assigned by the server.'}
          </Text>
          <Field
            accessibilityLabel={language === 'fi' ? 'Yrityksen nimi' : 'Business name'}
            value={name}
            onChangeText={setName}
            placeholder={language === 'fi' ? 'Yrityksen nimi' : 'Business name'}
            style={styles.input}
            editable={!businessId}
          />
          <Field
            accessibilityLabel={language === 'fi' ? 'Kaupunki' : 'City'}
            value={city}
            onChangeText={setCity}
            placeholder={language === 'fi' ? 'Kaupunki' : 'City'}
            style={styles.input}
          />
          <Pressable accessibilityRole="button" disabled={disabled0} accessibilityState={{disabled:disabled0}} onPress={() => void create()} style={[styles.primary, disabled0 && styles.disabled]}>
            {working ? <ActivityIndicator color={colors.disabledText} /> : <Text style={[styles.primaryText,disabled0 && styles.disabledText]}>{t('continue')}</Text>}
          </Pressable>
          {error ? <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text> : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = themed(colors=>({
  screen: {flex: 1, backgroundColor: colors.background} as const,
  fill: {flex: 1} as const,
  content: {width:"100%",maxWidth:560,alignSelf:"center",flexGrow: 1, padding: 24, gap: 16} as const,
  brand: {color: colors.primary, fontSize: 22, fontWeight: '800'} as const,
  title: {color: colors.text, fontSize: 28, fontWeight: '800'} as const,
  body: {color: colors.secondaryText, lineHeight: 22} as const,
  input: {backgroundColor: colors.input, color: colors.text, borderWidth: 1, borderColor: colors.outline, borderRadius: 14, padding: 16, fontSize: 16} as const,
  primary: {backgroundColor: colors.button, borderRadius: 15, padding: 16, minHeight: 54, alignItems: 'center', justifyContent: 'center'} as const,
  primaryText: {color: colors.onButton, fontWeight: '800', fontSize: 16} as const,
  disabledText:{color:colors.disabledText},
  disabled: {backgroundColor:colors.disabled} as const,
  error: {color: colors.error, backgroundColor: colors.surface, padding: 12, borderRadius: 12} as const,
}));
