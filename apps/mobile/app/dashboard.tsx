import {AppearanceSettings,Field,Mark} from '../lib/Appearance';
import {themed,useTheme} from '../lib/theme';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {CameraView, useCameraPermissions} from 'expo-camera';
import {useLocalSearchParams, useRouter} from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator, Share, Image,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {ApiEnvironment, ApiError, apiRequest} from '../lib/api';
import {Language, translate} from '../lib/i18n';
import {Business, useSession} from '../lib/session';

type Offer = {id:string; title:string; description:string; business_name:string; business_id:string};
type Entry = {id:string; business_name:string; amount:number; balance_after:number; created_at:string; type:string};
type Venue = {
  slug: string;
  name: string;
  city: string;
  description: string;
  business_id?: string;
  location_id?: string;
  category?: string;
  price_level?: number;
  distance_km?: number;
  open_now?: boolean;
};
type Wallet = {
  memberships: Array<{
    id: string;
    program_id: string;
    business_id: string;
    business_name: string;
    program_name: string;
    marketing_consent: boolean;
    stamp_balance: number;
    stamp_target: number;
  }>;
  rewards: Array<{id: string; membership_id:string; business_name: string; title_fi: string; title_en: string; status: string}>;
};
type Campaign = {message_fi:string; message_en:string; version:number; id: string; title_fi: string; title_en: string; status: string};
type Program = {id: string; name: string; stamp_target: number; active: boolean};


export default function Dashboard() {
  const styles=useStyles();
  const {colors}=useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{guest?: string; environment?: string}>();
  const isGuest = params.guest === '1';
  const environment: ApiEnvironment = params.environment === 'demo' ? 'demo' : 'primary';
  const {account, businesses, language, environment: sessionEnvironment, setLanguage, signOut, refreshAccount} = useSession();
  const t = useCallback((key: Parameters<typeof translate>[1]) => translate(language, key), [language]);
  const business = businesses[0];
  const isBusiness = !isGuest && !!business;
  const [tab, setTab] = useState('home');
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [briefing, setBriefing] = useState<Record<string, unknown> | null>(null);
  const latestSearch=useRef(0);
  const [offers,setOffers] = useState<Offer[]>([]);
  const [history,setHistory] = useState<Entry[]>([]);
  const [point,setPoint]=useState<{latitude:number;longitude:number}>();
  const [adminStats,setAdminStats]=useState<number>();
  const [city,setCity] = useState('');
  const [conversation,setConversation] = useState<string>();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [selectedVenue, setSelectedVenue] = useState<Record<string, unknown> | null>(null);
  const [selectedMembership, setSelectedMembership] = useState<Wallet['memberships'][number] | null>(null);
  const [qr, setQr] = useState('');
  useEffect(()=>{
    if(!qr)return;
    const timeout=setTimeout(()=>setQr(''),115000);
    return ()=>clearTimeout(timeout);
  },[qr]);
  const [chatText, setChatText] = useState('');
  const [chatAnswer, setChatAnswer] = useState('');
  const [programName, setProgramName] = useState('');
  const [campaignTitle, setCampaignTitle] = useState('');
  const [campaignMessage, setCampaignMessage] = useState('');
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [displayName, setDisplayName] = useState(account?.profile.display_name ?? '');
  const [settingsMessage, setSettingsMessage] = useState('');
  const [inbox, setInbox] = useState<Array<Record<string, unknown>>>([]);
  const [scanPreview, setScanPreview] = useState<Record<string, unknown> | null>(null);
  const [purchaseReference, setPurchaseReference] = useState('');
  const [stampCount, setStampCount] = useState('1');
  const [scannerEnabled, setScannerEnabled] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const apiEnvironment = isGuest ? environment : sessionEnvironment;
  const authToken = isGuest ? null : undefined;

  useEffect(() => {
    if (isBusiness && tab === 'home') setTab(business?.role === 'staff' ? 'scan' : 'overview');
  }, [business, isBusiness, tab]);

  const load = useCallback(async (refresh = false) => {
    setError('');
    setOffline(false);
    const search=++latestSearch.current;
    if (!refresh) setLoading(true);
    try {
      if (isGuest || (!isBusiness && (tab === 'home' || tab === 'explore'))) {
        const searchParams = new URLSearchParams({lang: language});
        if (tab === 'explore' && query.trim()) searchParams.set('q', query.trim());
        if(point){
          searchParams.set('latitude',String(point.latitude));
          searchParams.set('longitude',String(point.longitude));
        }
        if (tab === 'explore' && city.trim()) searchParams.set('city', city.trim());
        if (tab === 'explore' && category) searchParams.set('category', category);
        const cacheKey = `heybrighty.discovery.${apiEnvironment}.${language}.${searchParams.toString()}`;
        try {
          const result = await apiRequest<Venue[]>(`/v1/discover?${searchParams.toString()}`, {
            environment: apiEnvironment,
            token: authToken,
          });
          if(search!==latestSearch.current)return;
          setVenues(result);
          if(!point) await AsyncStorage.setItem(cacheKey, JSON.stringify(result));
        } catch (reason) {
          if(search!==latestSearch.current) return;
          const cached = point?null:await AsyncStorage.getItem(cacheKey);
          if (cached) {
            const cachedRows: unknown = JSON.parse(cached);
            if (!Array.isArray(cachedRows)) throw new ApiError(t('connectionError'));
            setVenues(cachedRows as Venue[]);
            setOffline(true);
          } else {
            throw reason;
          }
        }
        if (tab==='home' && !isGuest) {
          const [cards,deals,messages] = await Promise.all([
            apiRequest<Wallet>('/v1/me/wallet',{environment:apiEnvironment}),
            apiRequest<Offer[]>('/v1/public/offers?lang='+language,{environment:apiEnvironment}),
            apiRequest<{items:Record<string,unknown>[]}>('/v1/me/inbox',{environment:apiEnvironment}),
          ]);
          if(account?.is_admin) {
            const ops=await apiRequest<{unpublished_outbox_events:number}>('/v1/admin/operations',{environment:apiEnvironment});
            setAdminStats(ops.unpublished_outbox_events);
          }
          setWallet(cards);setOffers(deals);setInbox(messages.items);
        }
      } else if (tab === 'wallet' && !isBusiness) {
        setHistory(await apiRequest<Entry[]>('/v1/me/wallet/transactions',{environment:apiEnvironment}));
        setWallet(await apiRequest<Wallet>('/v1/me/wallet', {environment: apiEnvironment}));
      } else if (tab === 'inbox' && !isGuest) {
        const result = await apiRequest<{items: Array<Record<string, unknown>>}>('/v1/me/inbox', {environment: apiEnvironment});
        setInbox(result.items);
      } else if (tab === 'scan' && isBusiness && business) {
        setScannerEnabled(false);
        setScanPreview(null);
      } else if (tab === 'scan' && !isGuest && !isBusiness) {
        const result = await apiRequest<Wallet>('/v1/me/wallet', {environment: apiEnvironment});
        setWallet(result);
        if (!selectedMembership && result.memberships[0]) setSelectedMembership(result.memberships[0]);
      } else if (isBusiness && business) {
        if (tab === 'overview') {
          setMetrics(await apiRequest(`/v1/businesses/${business.id}/metrics`, {environment: apiEnvironment}));
        } else if (tab === 'loyalty') {
          setPrograms(await apiRequest(`/v1/businesses/${business.id}/programs`, {environment: apiEnvironment}));
        } else if (tab === 'campaigns') {
          setCampaigns(await apiRequest(`/v1/businesses/${business.id}/campaigns`, {environment: apiEnvironment}));
        } else if (tab === 'brighty') {
          setBriefing(await apiRequest(`/v1/businesses/${business.id}/today?locale=${language}`, {environment: apiEnvironment}));
        }
      }
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    } finally {
      if(search===latestSearch.current){setLoading(false); setRefreshing(false);}
    }
  }, [account?.is_admin, apiEnvironment, authToken, business, category, city, point, environment, isBusiness, isGuest, language, query, selectedMembership, t, tab]);

  useEffect(() => {
    const handle=setTimeout(()=>void load(),tab==='explore'?250:0);
    return ()=>clearTimeout(handle);
  }, [load,tab]);

  const customerTabs = useMemo(() => isGuest
    ? [['home', t('customerHome')], ['explore', t('explore')]]
    : [['home', t('customerHome')], ['explore', t('explore')], ['brighty', 'Brighty AI'], ['wallet', t('rewards')], ['profile', t('profile')]],
  [isGuest, language]);
  const businessTabs = useMemo(() => [
    ['overview', t('customerHome')],
    ['loyalty', t('wallet')],
    ['campaigns', t('campaigns')],
    ['brighty', t('brighty')],
    ['scan', t('scan')],
  ], [language]);

  async function createStampQr(membership: Wallet['memberships'][number], redeem = false) {
    setError('');
    try {
      const discovered = await apiRequest<Venue[]>('/v1/discover?lang=en', {environment: apiEnvironment});
      const location = discovered.find(item => item.business_id === membership.business_id)?.location_id;
      if (!location) throw new ApiError('This business has no published location available for QR visits.');
      const reward = redeem ? wallet?.rewards.find(item => item.status === 'available' && item.membership_id === membership.id) : undefined;
      if (redeem && !reward) throw new ApiError('No available reward to redeem.');
      const result = await apiRequest<{token: string}>('/v1/scan-tokens', {
        method: 'POST',
        environment: apiEnvironment,
        body: redeem
          ? {purpose: 'redeem', location_id: location, reward_id: reward?.id}
          : {purpose: 'earn', location_id: location, program_id: membership.program_id},
      });
      setSelectedMembership(membership);
      setTab('scan');
      setQr(result.token);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function markInboxRead(itemId: string) {
    try {
      await apiRequest(`/v1/me/inbox/${itemId}/read`, {method: 'POST', environment: apiEnvironment});
      setInbox(current => current.map(item => item.id === itemId ? {...item, read_at: new Date().toISOString()} : item));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function sendChat() {
    if (!chatText.trim()) return;
    setError('');
    try {
      const result = await apiRequest<{answer: string; conversation_id:string}>('/v1/chat', {
        method: 'POST',
        environment: apiEnvironment,
        body: {message: chatText.trim(), locale: language, conversation_id:conversation},
      });
      setConversation(result.conversation_id);
      setChatAnswer(previous => [previous,chatText.trim(),'Brighty · '+result.answer].filter(Boolean).join('\n\n'));
      setChatText('');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function createProgram() {
    if (!business || !programName.trim()) return;
    setError('');
    try {
      await apiRequest(`/v1/businesses/${business.id}/programs`, {
        method: 'POST',
        environment: apiEnvironment,
        body: {
          name: programName.trim(),
          stamp_target: 10,
          max_stamps_per_visit: 1,
          reward_title_fi: 'Palkinto',
          reward_title_en: 'Reward',
        },
      });
      setProgramName('');
      await load(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function createCampaign() {
    if (!business || !campaignTitle.trim() || !campaignMessage.trim()) return;
    setError('');
    try {
      await apiRequest('/v1/campaigns', {
        method: 'POST',
        environment: apiEnvironment,
        body: {
          business_id: business.id,
          title_fi: campaignTitle.trim(),
          title_en: campaignTitle.trim(),
          message_fi: campaignMessage.trim(),
          message_en: campaignMessage.trim(),
          offer_fi: campaignMessage.trim(),
          offer_en: campaignMessage.trim(),
          audience_type: 'all_consented',
        },
      });
      setCampaignTitle('');
      setCampaignMessage('');
      await load(true);
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function openLocation(venue: Venue) {
    if (!venue.slug) return;
    try {
      setSelectedVenue(await apiRequest(`/v1/public/locations/${venue.slug}?lang=${language}`, {
        environment: apiEnvironment,
        token: null,
      }));
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function onBarcodeScanned({data}: {data: string}) {
    setScannerEnabled(false);
    setError('');
    try {
      const preview = await apiRequest<Record<string, unknown>>('/v1/scans/preview', {
        method: 'POST',
        environment: apiEnvironment,
        body: {token: data},
      });
      setScanPreview({...preview, token: data});
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function completeBusinessScan() {
    if (!scanPreview || !business || typeof scanPreview.token !== 'string') return;
    setError('');
    try {
      if (scanPreview.purpose === 'earn') {
        if (!purchaseReference.trim()) throw new ApiError(language === 'fi' ? 'Lisää kuitin tunniste.' : 'Enter a receipt reference.');
        await apiRequest('/v1/stamps', {
          method: 'POST',
          environment: apiEnvironment,
          headers: {'Idempotency-Key': `mobile-${Date.now()}`},
          body: {
            token: scanPreview.token,
            purchase_reference: purchaseReference.trim(),
            stamp_count: Math.max(1, Math.min(10, Number(stampCount) || 1)),
          },
        });
      } else {
        const rewardId = String(scanPreview.reward_id ?? '');
        await apiRequest(`/v1/rewards/${rewardId}/redeem`, {
          method: 'POST',
          environment: apiEnvironment,
          headers: {'Idempotency-Key': `mobile-${Date.now()}`},
          body: {token: scanPreview.token},
        });
      }
      setScanPreview(null);
      setPurchaseReference('');
      Alert.alert(t('scan'), language === 'fi' ? 'Tapahtuma vahvistettu.' : 'Transaction confirmed.');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function updateProfile() {
    try {
      await apiRequest('/v1/me/profile', {environment:apiEnvironment, method: 'PATCH', body: {display_name: displayName}});
      await refreshAccount();
      setSettingsMessage(language === 'fi' ? 'Profiili päivitetty.' : 'Profile updated.');
    } catch (reason) {
      setSettingsMessage(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function exportData() {
    try {
      const data = await apiRequest('/v1/me/export', {method:'POST', environment:apiEnvironment});
      await Share.share({message:JSON.stringify(data,null,2)});
    } catch (reason) {
      setSettingsMessage(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  async function deleteAccount() {
    if (!account) return;
    Alert.alert(
      language === 'fi' ? 'Poista tili?' : 'Delete account?',
      language === 'fi' ? 'Tämä pyytää tilin poistamista.' : 'This submits an account deletion request.',
      [
        {text: language === 'fi' ? 'Peruuta' : 'Cancel', style: 'cancel'},
        {text: language === 'fi' ? 'Poista' : 'Delete', style: 'destructive', onPress: () => {
          void apiRequest('/v1/me', {environment:apiEnvironment, method: 'DELETE', body: {email_confirmation: account.email}})
            .then(() => signOut().catch(()=>undefined))
            .then(() => router.replace('/onboarding'))
            .catch(reason => setSettingsMessage(reason instanceof ApiError ? reason.message : t('connectionError')));
        }},
      ],
    );
  }

  async function nearby(){
    if(point){setPoint(undefined);return;}
    try {
      const permission=await Location.requestForegroundPermissionsAsync();
      if(!permission.granted) throw new Error();
      const {coords}=await Location.getCurrentPositionAsync({accuracy:Location.Accuracy.Balanced});
      setCity('');
      setPoint({latitude:Math.round(coords.latitude*1000)/1000,longitude:Math.round(coords.longitude*1000)/1000});
    } catch {Alert.alert(t('explore'),fi?'Sijainti ei ole käytettävissä. Hae kaupungin nimellä.':'Location unavailable. Search by city instead.');}
  }

  function approve(c:Campaign) {
    Alert.alert(fi?c.title_fi:c.title_en,(fi?c.message_fi:c.message_en)+' · v'+c.version,[
      {text:t('cancel'),style:'cancel'},
      {text:fi?'Hyväksy':'Approve',onPress:()=>void apiRequest('/v1/campaigns/'+c.id+'/approve',{
        environment:apiEnvironment,method:'POST',body:{confirm:true,version:c.version}
      }).then(()=>load(true)).catch(e=>setError(e.message))},
    ]);
  }

  async function join(program_id:string) {
    try {
      await apiRequest('/v1/memberships',{method:'POST',environment:apiEnvironment,body:{program_id,marketing_consent:false}});
      setSelectedVenue(null);
      setTab('wallet');
    } catch (reason) {Alert.alert(t('rewards'),reason instanceof ApiError ? reason.message : t('connectionError'));}
  }

  async function marketing(card:Wallet['memberships'][number]) {
    try {
      await apiRequest('/v1/me/consents',{method:'POST',environment:apiEnvironment,body:{
        purpose:'marketing',granted:!card.marketing_consent,business_id:card.business_id,program_id:card.program_id,policy_version:'1'
      }});
      await load(true);
    } catch(reason){setError(reason instanceof ApiError ? reason.message : t('connectionError'));}
  }

  const tabs = isBusiness ? business.role==='staff' ? [['scan',t('scan')],['profile',t('profile')]] : businessTabs : customerTabs;
  const icons:Record<string,string>={home:'⌂',overview:'⌂',explore:'⌕',brighty:'✦',wallet:'★',loyalty:'★',profile:'●',campaigns:'◈',scan:'▦'};
  const fi=language==='fi';

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <View style={{flexDirection:"row",alignItems:"center",gap:10,flex:1}}><Mark size={40}/><View style={{flex:1}}>
          <Text style={styles.brand}>{t('brand')}</Text>
          <Text style={styles.tagline}>{isBusiness ? business?.name : t('tagline')}</Text>
        </View></View>
        <View style={styles.headerActions}>
          {!isGuest ? <Pressable accessibilityRole="button" accessibilityLabel={language === 'fi' ? 'Ilmoitukset' : 'Notifications'} onPress={() => setTab('inbox')} style={styles.iconButton}><Text style={styles.iconText}>🔔</Text></Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={t('profile')} onPress={() => setSettingsVisible(true)} style={styles.profileButton}>
            <Text style={styles.profileButtonText}>{(account?.profile.display_name || account?.email || 'H').slice(0, 1).toUpperCase()}</Text>
          </Pressable>
        </View>
      </View>
      {offline ? <Text style={styles.offline}>{t('offline')}</Text> : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => {setRefreshing(true); void load(true);}} tintColor={colors.primary} />}
        keyboardShouldPersistTaps="handled"
      >
        {isGuest && (
          <View style={styles.guestBanner}>
            <Text style={styles.guestText}>{language === 'fi' ? 'Vierastila · vain julkaistujen yritysten selailu' : 'Guest mode · browse published businesses only'}</Text>
            <Pressable accessibilityRole="button" onPress={() => router.replace('/auth')}>
              <Text style={styles.link}>{t('signIn')}</Text>
            </Pressable>
          </View>
        )}
        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error || t('connectionError')}</Text>
            <Pressable accessibilityRole="button" onPress={() => void load(true)}><Text style={styles.link}>{t('retry')}</Text></Pressable>
          </View>
        ) : null}
        {loading && !venues.length && !wallet && !metrics ? <Skeleton /> : null}
        {apiEnvironment==='demo' && <Text style={styles.muted}>DEMO · {account?.profile.display_name}</Text>}
        {!isGuest && !isBusiness && tab==='home' && <View style={styles.section}>
          <Text style={styles.pageTitle}>{fi?'Hei':'Hello'}, {account?.profile.display_name || account?.email.split('@')[0]}!</Text>
          <ActionButton title={fi?'✦ Kysy Brightylta':'✦ Ask Brighty'} onPress={()=>setTab('brighty')}/>
          <ActionButton secondary title={t('rewards')+' · '+(wallet?.memberships.reduce((n,m)=>n+m.stamp_balance,0) ?? 0)+' '+(fi?'leimaa':'stamps')} onPress={()=>setTab('wallet')}/>
          <ActionButton secondary title={(fi?'Ilmoitukset':'Notifications')+' · '+inbox.filter(m=>!m.read_at).length} onPress={()=>setTab('inbox')}/>
          {!!offers.length && <Text style={styles.sectionTitle}>{fi?'Voimassa olevat edut':'Current offers'}</Text>}
          {offers.slice(0,3).map(o=><View key={o.id} style={styles.card}><View style={styles.flex}><Text style={styles.cardTitle}>{o.business_name} · {o.title}</Text><Text style={styles.body}>{o.description}</Text></View></View>)}
        </View>}
        {account?.is_admin && !isGuest && tab==='home' && <View style={styles.section}>
          <Text style={styles.sectionTitle}>{fi?'Ylläpito':'Administration'}</Text>
          <Text style={styles.body}>{fi?'Välittämättömät tapahtumat':'Pending outbox events'} · {adminStats ?? '…'}</Text>
        </View>}
        {!isBusiness && (tab==='home'||tab==='explore') && <ActionButton secondary title={point?(fi?'Poista sijaintirajaus':'Clear nearby filter'):(fi?'Lähellä minua · 25 km':'Near me · 25 km')} onPress={()=>void nearby()}/>}
        {tab==='explore' && <Field value={city} onChangeText={setCity} accessibilityLabel={fi?'Kaupunki':'City'} placeholder={fi?'Kaupunki':'City'} style={styles.input}/>}
        {!isBusiness && (tab === 'home' || tab === 'explore' || isGuest) && (
          <CustomerDiscovery
            language={language}
            venues={venues}
            query={query}
            category={category}
            tab={tab}
            setQuery={setQuery}
            setCategory={setCategory}
            openLocation={openLocation}
            t={t}
          />
        )}
        {!isGuest && !isBusiness && tab === 'wallet' && <CustomerWallet language={language} wallet={wallet} setSelectedMembership={setSelectedMembership} createStampQr={createStampQr} t={t} />}
        {!isGuest && !isBusiness && tab==='wallet' && <>
          {wallet?.memberships.map(card=><ActionButton key={card.id} secondary title={card.business_name+' · '+(card.marketing_consent?(fi?'Peru markkinointilupa':'Unsubscribe from marketing'):(fi?'Salli markkinointi':'Allow marketing'))} onPress={()=>void marketing(card)}/>)}
          <Text style={styles.sectionTitle}>{fi?'Tapahtumat':'Transactions'}</Text>
          {history.map(e=><View style={styles.card} key={e.id}><View style={styles.flex}><Text style={styles.cardTitle}>{e.business_name} · {e.amount>0?'+':''}{e.amount}</Text><Text style={styles.muted}>{new Date(e.created_at).toLocaleDateString(fi?'fi-FI':'en-GB')} · {fi?'Saldo':'Balance'} {e.balance_after}</Text></View></View>)}
        </>}
        {!isGuest && tab === 'inbox' && <NotificationInbox items={inbox} language={language} onRead={markInboxRead} t={t} />}
        {!isGuest && !isBusiness && tab === 'scan' && <CustomerScan language={language} wallet={wallet} selectedMembership={selectedMembership} setSelectedMembership={setSelectedMembership} createStampQr={createStampQr} qr={qr} setQr={setQr} t={t} />}
        {!isGuest && !isBusiness && tab === 'brighty' && (
          <BrightyChat language={language} chatText={chatText} setChatText={setChatText} chatAnswer={chatAnswer} sendChat={sendChat} t={t} />
        )}
        {isBusiness && tab === 'overview' && <BusinessOverview business={business} metrics={metrics} language={language} t={t} />}
        {isBusiness && tab==='overview' && business.role==='owner' && <OwnerTools key={business.id} business={business}/>}
        {isBusiness && tab==='campaigns' && business.role==='owner' && campaigns.filter(c=>c.status==='draft').map(c=><ActionButton key={c.id} title={(fi?'Tarkista':'Review')+' · '+(fi?c.title_fi:c.title_en)} onPress={()=>approve(c)}/>)}
        {isBusiness && tab === 'loyalty' && <BusinessLoyalty programs={programs} programName={programName} setProgramName={setProgramName} createProgram={createProgram} language={language} t={t} />}
        {isBusiness && tab === 'campaigns' && <BusinessCampaigns campaigns={campaigns} title={campaignTitle} setTitle={setCampaignTitle} message={campaignMessage} setMessage={setCampaignMessage} createCampaign={createCampaign} language={language} t={t} />}
        {isBusiness && tab === 'brighty' && <BusinessBrighty briefing={briefing} language={language} t={t} />}
        {isBusiness && tab === 'scan' && (
          <BusinessScanner
            language={language}
            enabled={scannerEnabled}
            setEnabled={setScannerEnabled}
            permission={cameraPermission}
            requestPermission={requestCameraPermission}
            onBarcodeScanned={onBarcodeScanned}
            preview={scanPreview}
            purchaseReference={purchaseReference}
            setPurchaseReference={setPurchaseReference}
            stampCount={stampCount}
            setStampCount={setStampCount}
            complete={completeBusinessScan}
            reset={() => {setScanPreview(null); setScannerEnabled(true);}}
          />
        )}
      </ScrollView>
      <View style={styles.tabBar}>
        {tabs.map(([key, label]) => (
          <Pressable key={key} accessibilityRole="button" accessibilityState={{selected: tab === key}} onPress={() => key==='profile'?setSettingsVisible(true):setTab(key)} style={[styles.tab, tab === key && styles.tabActive]}>
            <Text accessible={false} style={styles.cardTitle}>{icons[key]}</Text>
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Modal visible={settingsVisible} animationType="slide" transparent onRequestClose={() => setSettingsVisible(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>{t('profile')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={fi?"Sulje":"Close"} hitSlop={14} onPress={() => setSettingsVisible(false)}><Text style={styles.link}>×</Text></Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{gap:12}}>
            <AppearanceSettings fi={fi}/>
            <Text style={styles.muted}>{account?.email || (isGuest ? t('guest') : '')}</Text>
            {!isGuest && (
              <>
                <Field accessibilityLabel={language === 'fi' ? 'Näyttönimi' : 'Display name'} value={displayName} onChangeText={setDisplayName} placeholder={language === 'fi' ? 'Näyttönimi' : 'Display name'} style={styles.input} />
                <ActionButton title={language === 'fi' ? 'Tallenna profiili' : 'Save profile'} onPress={() => void updateProfile()} />
                {!isBusiness && apiEnvironment!=='demo' ? <ActionButton title={t('businessAccount')} secondary onPress={() => {setSettingsVisible(false); router.push('/business-setup');}} /> : null}
                <ActionButton title={language === 'fi' ? 'Vie tietoni' : 'Export my data'} secondary onPress={() => void exportData()} />
                {apiEnvironment!=='demo' && <ActionButton title={fi?'Pyydä tilin poistoa':'Request account deletion'} secondary onPress={deleteAccount} />}
                <ActionButton title={t('logout')} secondary onPress={() => void signOut().catch(()=>Alert.alert(t('logout'),t('connectionError'))).finally(() => router.replace('/onboarding'))} />
              </>
            )}
            <ActionButton title={language === 'fi' ? 'English' : 'Suomi'} secondary onPress={() => {
              void setLanguage(language === 'fi' ? 'en' : 'fi').catch(reason => setSettingsMessage(reason instanceof ApiError ? reason.message : t('connectionError')));
            }} />
            {settingsMessage ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{settingsMessage}</Text> : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={!!selectedVenue} animationType="slide" transparent onRequestClose={() => setSelectedVenue(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.sectionTitle}>{String(selectedVenue?.business_name ?? '')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={fi?"Sulje":"Close"} hitSlop={14} onPress={() => setSelectedVenue(null)}><Text style={styles.link}>×</Text></Pressable>
            </View>
            <Text style={styles.muted}>{String(selectedVenue?.location_name ?? '')} · {String(selectedVenue?.city ?? '')}</Text>
            <ScrollView style={{maxHeight:420}}>
            <Text style={styles.body}>{String(selectedVenue?.address ?? '')}</Text>
            {apiEnvironment==='demo' && selectedVenue?.slug==='demo-location-04' &&
              <Image source={require('../assets/kallansilta.png')} style={{width:'100%',aspectRatio:1.5,borderRadius:16}} accessibilityLabel={fi?'Lohikeitto ja ruisleipä':'Salmon soup and rye bread'} />}
            <Text style={styles.body}>{String(selectedVenue?.description ?? '')}</Text>
            {Array.isArray(selectedVenue?.opening_hours) && (selectedVenue?.opening_hours as Array<Record<string, unknown>>).map((hours, index) => (
              <Text key={index} style={styles.muted}>
                {language === 'fi' ? 'Viikonpäivä' : 'Weekday'} {String(hours.weekday)}: {hours.closed ? (language === 'fi' ? 'suljettu' : 'closed') : `${String(hours.opens_at)}–${String(hours.closes_at)}`}
              </Text>
            ))}
            {Array.isArray(selectedVenue?.offers) && selectedVenue.offers.map((o:Offer)=><View key={o.id} style={styles.section}><Text style={styles.sectionTitle}>{o.title}</Text><Text style={styles.body}>{o.description}</Text></View>)}
            {Array.isArray(selectedVenue?.programs) && selectedVenue.programs.map((p:Program)=><View key={p.id} style={styles.section}>
              <Text style={styles.cardTitle}>{p.name} · {p.stamp_target} {fi?'leimaa':'stamps'}</Text>
              {!isGuest && !isBusiness && <ActionButton title={fi?'Avaa kanta-asiakaskortti':'Open loyalty card'} onPress={()=>void join(p.id)}/>}
            </View>)}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function OwnerTools({business}:{business:Business}) {
  const styles=useStyles();
  const {language,environment,refreshAccount}=useSession();
  const fi=language==='fi';
  const base='/v1/businesses/'+business.id;
  const [locations,setLocations]=useState<Array<{id:string;name:string;published:boolean}>>([]);
  const [team,setTeam]=useState<Array<{email:string;role:string}>>([]);
  const [fields,setFields]=useState<Record<string,string>>({name:business.name});
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  const refresh=useCallback(async()=>{
    const [sites,members]=await Promise.all([
      apiRequest<typeof locations>(base+'/locations',{environment}),
      apiRequest<typeof team>(base+'/team',{environment}),
    ]);
    setLocations(sites);setTeam(members);
  },[base,environment]);
  useEffect(()=>{void refresh().catch(e=>setMessage(e.message));},[refresh]);

  async function save(path:string,body:object,method='POST'){
    if(pending)return;
    setPending(true);
    try {
      await apiRequest(base+path,{method,body,environment});
      await refresh();await refreshAccount();
      setMessage(fi?'Tallennettu':'Saved');
    }catch(e){setMessage(e instanceof Error?e.message:'Error');}
    finally{setPending(false);}
  }
  function input(key:string,label:string){
    return <Field accessibilityLabel={label} placeholder={label} style={styles.input} value={fields[key]??''}
      onChangeText={value=>setFields(old=>({...old,[key]:value}))}/>;
  }
  function toggle(path:string,published:boolean){
    return <ActionButton secondary title={published?(fi?'Piilota':'Unpublish'):(fi?'Julkaise':'Publish')}
      onPress={()=>void save(path,{published:!published},'PATCH')}/>;
  }
  return <View style={styles.section}>
    <Text style={styles.sectionTitle}>{fi?'Yritys':'Business'}</Text>
    {input('name',fi?'Yrityksen nimi':'Business name')}
    <ActionButton title={fi?'Tallenna nimi':'Save name'} onPress={()=>void save('',{name:fields.name.trim()},'PATCH')}/>
    {toggle('',business.published)}
    <Text style={styles.sectionTitle}>{fi?'Tiimi ja toimipaikat':'Team and locations'}</Text>
    {team.map(m=><Text key={m.email} style={styles.body}>{m.email} · {m.role}</Text>)}
    {input('email',fi?'Työntekijän sähköposti':'Employee email')}
    {locations.map(l=><View style={styles.section} key={l.id}>
      <Text style={styles.cardTitle}>{l.name}</Text>
      {toggle('/locations/'+l.id,l.published)}
      {!!fields.email?.includes('@') && <ActionButton title={(fi?'Kutsu työntekijä · ':'Invite employee · ')+l.name}
        onPress={()=>void save('/invitations',{email:fields.email.trim(),role:'staff',location_ids:[l.id]})}/>}
    </View>)}
    {input('site',fi?'Uusi toimipaikka':'New location')}
    {input('city',fi?'Kaupunki':'City')}
    <ActionButton title={fi?'Lisää toimipaikka':'Add location'} onPress={()=>void save('/locations',{name:fields.site,city:fields.city})}/>
    <Text style={styles.sectionTitle}>{fi?'Uusi etu · 7 päivää':'New offer · 7 days'}</Text>
    {input('title_fi','Otsikko')}{input('title_en','Title')}
    {input('description_fi','Ehdot')}{input('description_en','Terms')}
    <ActionButton title={fi?'Tarkista etu':'Review offer'} onPress={()=>Alert.alert(fields.title_fi+' / '+fields.title_en,
      fields.description_fi+' / '+fields.description_en,[
        {text:fi?'Peruuta':'Cancel',style:'cancel'},
        {text:fi?'Julkaise':'Publish',onPress:()=>void save('/offers',{title_fi:fields.title_fi,title_en:fields.title_en,
          description_fi:fields.description_fi,description_en:fields.description_en,days:7,confirm:true})}
      ])}/>
    <Text accessibilityLiveRegion="polite" style={styles.body}>{pending?'…':message}</Text>
  </View>;
}

function CustomerDiscovery({language, venues, query, category, tab, setQuery, setCategory, openLocation, t}: {
  language: Language;
  venues: Venue[];
  query: string;
  category: string;
  tab: string;
  setQuery: (value: string) => void;
  setCategory: (value: string) => void;
  openLocation: (venue: Venue) => void;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  const {environment: listingEnvironment} = useSession();
  const categories = [
    ['', language === 'fi' ? 'Kaikki' : 'All'],
    ['cafe', language === 'fi' ? 'Kahvilat' : 'Cafés'],
    ['restaurant', language === 'fi' ? 'Ravintolat' : 'Restaurants'],
    ['bakery', language === 'fi' ? 'Leipomot' : 'Bakeries'],
    ['salon', language === 'fi' ? 'Kauneus' : 'Beauty'],
  ];
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{tab === 'home' ? t('customerHome') : t('explore')}</Text>
      {tab === 'explore' ? (
        <>
          <Field accessibilityLabel={t('search')} value={query} onChangeText={setQuery} placeholder={t('search')} style={styles.input} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {categories.map(([value, label]) => (
              <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: category === value}} onPress={() => setCategory(value)} style={[styles.chip, category === value && styles.chipSelected]}>
                <Text style={[styles.chipText, category === value && styles.chipTextSelected]}>{label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : (
        <Text style={styles.body}>{language === 'fi' ? 'Löydä paikallisia yrityksiä läheltäsi.' : 'Find local businesses near you.'}</Text>
      )}
      {!venues.length ? <EmptyState text={t('noResults')} /> : null}
      {venues.map(venue => (
        <Pressable key={venue.slug} accessibilityRole="button" onPress={() => void openLocation(venue)} style={styles.card}>
          {listingEnvironment==='demo' && venue.slug==='demo-location-04'
            ? <Image source={require('../assets/kallansilta.png')} style={{width:72,height:72,borderRadius:16}} />
            : <View style={styles.venueMark}><Text style={styles.venueMarkText}>{venue.name.slice(0, 1)}</Text></View>}
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{venue.name}</Text>
            <Text style={styles.muted}>{venue.city}{venue.distance_km === undefined ? '' : ` · ${venue.distance_km} km`}</Text>
            <Text style={styles.body}>{venue.description}</Text>
          </View>
          {venue.open_now ? <View style={styles.openDot} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

function CustomerWallet({language, wallet, setSelectedMembership, createStampQr, t}: {
  language: Language;
  wallet: Wallet | null;
  setSelectedMembership: (membership: Wallet['memberships'][number]) => void;
  createStampQr: (membership: Wallet['memberships'][number], redeem?: boolean) => Promise<void>;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  if (!wallet?.memberships.length) return <View style={styles.section}><Text style={styles.pageTitle}>{t('wallet')}</Text><EmptyState text={t('noCards')} /></View>;
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('wallet')}</Text>
      {wallet.memberships.map(membership => (
        <Pressable accessibilityRole="button" key={membership.id} onPress={() => void createStampQr(membership)} style={styles.walletCard}>
          <Text style={styles.walletEyebrow}>{membership.business_name}</Text>
          <Text style={styles.walletTitle}>{membership.program_name}</Text>
          <Text style={styles.stampCount}>{membership.stamp_balance} / {membership.stamp_target}</Text>
          <View style={styles.stampRow}>
            {Array.from({length: Math.min(membership.stamp_target, 10)}).map((_, index) => (
              <View key={index} style={[styles.stamp, index < membership.stamp_balance && styles.stampFilled]} />
            ))}
          </View>
          <View>
            <Text style={styles.walletTitle}>{language === 'fi' ? 'Hanki leima' : 'Get a stamp'}</Text>
          </View>
        </Pressable>
      ))}
      <Text style={styles.sectionTitle}>{t('rewards')}</Text>
      {wallet.rewards.map(reward => (
        <View key={reward.id} style={styles.card}>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{language === 'fi' ? reward.title_fi : reward.title_en}</Text>
            <Text style={styles.muted}>{reward.business_name} · {reward.status}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function NotificationInbox({items, language, onRead, t}: {
  items: Array<Record<string, unknown>>;
  language: Language;
  onRead: (itemId: string) => Promise<void>;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{language === 'fi' ? 'Ilmoitukset' : 'Notifications'}</Text>
      {!items.length ? <EmptyState text={language === 'fi' ? 'Ei ilmoituksia.' : 'No notifications yet.'} /> : null}
      {items.map(item => (
        <Pressable key={String(item.id)} accessibilityRole="button" onPress={() => item.read_at ? undefined : void onRead(String(item.id))} style={styles.card}>
          <View style={styles.flex}>
            <Text style={styles.cardTitle}>{String(item.title ?? '')}</Text>
            <Text style={styles.body}>{String(item.body ?? '')}</Text>
            <Text style={styles.muted}>{String(item.created_at ?? '')}</Text>
          </View>
          {!item.read_at ? <View style={styles.openDot} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

function CustomerScan({language, wallet, selectedMembership, setSelectedMembership, createStampQr, qr, setQr, t}: {
  language: Language;
  wallet: Wallet | null;
  selectedMembership: Wallet['memberships'][number] | null;
  setSelectedMembership: (membership: Wallet['memberships'][number]) => void;
  createStampQr: (membership: Wallet['memberships'][number], redeem?: boolean) => Promise<void>;
  qr: string;
  setQr: (value: string) => void;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  const {colors}=useTheme();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('scan')}</Text>
      <Text style={styles.body}>{language === 'fi' ? 'Näytä leimaus- tai lunastuskoodi henkilökunnalle.' : 'Show an earn or redemption code to the business staff.'}</Text>
      {wallet?.memberships.map(membership => (
        <Pressable key={membership.id} onPress={() => {setSelectedMembership(membership); setQr('');}} style={[styles.card, selectedMembership?.id === membership.id && styles.selectedCard]}>
          <Text style={styles.cardTitle}>{membership.business_name}</Text>
          <Text style={styles.muted}>{membership.program_name}</Text>
        </Pressable>
      ))}
      {selectedMembership ? (
        <>
          <ActionButton title={t('showCode')} onPress={() => void createStampQr(selectedMembership)} />
          {wallet?.rewards.some(item => item.status === 'available' && item.membership_id === selectedMembership.id) ? (
            <ActionButton title={language === 'fi' ? 'Luo palkinnon lunastuskoodi' : 'Create reward redemption QR'} secondary onPress={() => void createStampQr(selectedMembership, true)} />
          ) : null}
        </>
      ) : <EmptyState text={t('noCards')} />}
      {qr ? <View style={styles.qrCard}><QRCode value={qr} size={220} quietZone={12} color={colors.qrInk} backgroundColor={colors.qrPaper} /><Text style={styles.muted}>{t('stampCode')}</Text></View> : null}
    </View>
  );
}

function BrightyChat({language, chatText, setChatText, chatAnswer, sendChat, t}: {
  language: Language;
  chatText: string;
  setChatText: (value: string) => void;
  chatAnswer: string;
  sendChat: () => Promise<void>;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('brighty')}</Text>
      <Text style={styles.body}>{language === 'fi' ? 'Brighty käyttää julkaistua hakemistoa ja vastaa näkyvästi tietolähteisiin perustuen.' : 'Brighty searches the published directory and labels its database-backed answers.'}</Text>
      {chatAnswer ? <View style={styles.answer}><Text style={styles.body}>{chatAnswer}</Text></View> : null}
      <Field accessibilityLabel={t('chatPlaceholder')} value={chatText} onChangeText={setChatText} placeholder={t('chatPlaceholder')} style={[styles.input, styles.multiline]} multiline />
      <ActionButton title={t('send')} onPress={() => void sendChat()} />
    </View>
  );
}

function BusinessOverview({business, metrics, language, t}: {business?: Business; metrics: Record<string, unknown> | null; language: Language; t: (key: Parameters<typeof translate>[1]) => string}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('ownerDashboard')}</Text>
      <Text style={styles.body}>{business?.name} · {business?.role}</Text>
      <Text style={styles.sectionTitle}>{t('metrics')}</Text>
      <View style={styles.metricRow}>
        <Metric label={t('visits')} value={metrics?.visits ?? '—'} />
        <Metric label={t('members')} value={metrics?.unique_members ?? '—'} />
      </View>
      <View style={styles.metricRow}>
        <Metric label={language === 'fi' ? 'Leimat' : 'Stamps'} value={metrics?.stamps_issued ?? '—'} />
        <Metric label={t('rewards')} value={metrics?.rewards_unlocked ?? '—'} />
      </View>
      {metrics?.revenue_note ? <Text style={styles.muted}>{String(metrics.revenue_note)}</Text> : null}
    </View>
  );
}

function BusinessLoyalty({programs, programName, setProgramName, createProgram, language, t}: {
  programs: Program[];
  programName: string;
  setProgramName: (value: string) => void;
  createProgram: () => Promise<void>;
  language: Language;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('programs')}</Text>
      {programs.map(program => <View key={program.id} style={styles.card}><Text style={styles.cardTitle}>{program.name}</Text><Text style={styles.muted}>{program.stamp_target} {language === 'fi' ? 'leimaa' : 'stamps'} · {program.active ? 'Active' : 'Paused'}</Text></View>)}
      <Text style={styles.sectionTitle}>{language === 'fi' ? 'Uusi leimaohjelma' : 'New stamp program'}</Text>
      <Field accessibilityLabel={language === 'fi' ? 'Ohjelman nimi' : 'Program name'} value={programName} onChangeText={setProgramName} placeholder={language === 'fi' ? 'Ohjelman nimi' : 'Program name'} style={styles.input} />
      <ActionButton title={language === 'fi' ? 'Luo ohjelma' : 'Create program'} onPress={() => void createProgram()} />
    </View>
  );
}

function BusinessCampaigns({campaigns, title, setTitle, message, setMessage, createCampaign, language, t}: {
  campaigns: Campaign[];
  title: string;
  setTitle: (value: string) => void;
  message: string;
  setMessage: (value: string) => void;
  createCampaign: () => Promise<void>;
  language: Language;
  t: (key: Parameters<typeof translate>[1]) => string;
}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('campaigns')}</Text>
      <Text style={styles.note}>{language === 'fi' ? 'Luonnokset eivät lähetä viestejä. Kampanjalähetys ei ole käytössä.' : 'Drafts do not send messages. Campaign delivery is not configured.'}</Text>
      {campaigns.map(campaign => <View key={campaign.id} style={styles.card}><Text style={styles.cardTitle}>{language === 'fi' ? campaign.title_fi : campaign.title_en}</Text><Text style={styles.muted}>{campaign.status}</Text></View>)}
      <Field accessibilityLabel={language === 'fi' ? 'Kampanjan nimi' : 'Campaign title'} value={title} onChangeText={setTitle} placeholder={language === 'fi' ? 'Kampanjan nimi' : 'Campaign title'} style={styles.input} />
      <Field accessibilityLabel={language === 'fi' ? 'Kampanjan viesti' : 'Campaign message'} value={message} onChangeText={setMessage} placeholder={language === 'fi' ? 'Kirjoita kampanjaviesti' : 'Write your campaign message'} style={[styles.input, styles.multiline]} multiline />
      <ActionButton title={t('newCampaign')} onPress={() => void createCampaign()} />
    </View>
  );
}

function BusinessBrighty({briefing, language, t}: {briefing: Record<string, unknown> | null; language: Language; t: (key: Parameters<typeof translate>[1]) => string}) {
  const styles=useStyles();
  const [seo, setSeo] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const {businesses, environment} = useSession();
  const business = businesses[0];

  async function loadSeo() {
    if (!business) return;
    try {
      setSeo(await apiRequest(`/v1/businesses/${business.id}/seo`, {environment}));
      setError('');
    } catch (reason) {
      setError(reason instanceof ApiError ? reason.message : t('connectionError'));
    }
  }

  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{t('brighty')}</Text>
      <Text style={styles.body}>{language === 'fi' ? 'Päivän katsaus perustuu kirjattuihin kanta-asiakaskäynteihin. Tekoälymallia ei ole yhdistetty.' : 'This daily brief uses recorded loyalty visits. No live AI model is connected.'}</Text>
      {briefing ? <View style={styles.answer}><Text style={styles.cardTitle}>{String(briefing.observation ?? '')}</Text><Text style={styles.body}>{String(briefing.proposed_action ?? '')}</Text><Text style={styles.muted}>{String(briefing.uncertainty ?? '')}</Text></View> : <EmptyState text={language === 'fi' ? 'Päivän katsausta ei voitu ladata.' : 'The daily briefing could not be loaded.'} />}
      <ActionButton title={language === 'fi' ? 'Analysoi paikallinen näkyvyys' : 'Analyze local visibility'} secondary onPress={() => void loadSeo()} />
      {seo ? <Text style={styles.body}>{JSON.stringify(seo.suggestions ?? [])}</Text> : null}
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function BusinessScanner({language, enabled, setEnabled, permission, requestPermission, onBarcodeScanned, preview, purchaseReference, setPurchaseReference, stampCount, setStampCount, complete, reset}: {
  language: Language;
  enabled: boolean;
  setEnabled: (value: boolean) => void;
  permission: {granted: boolean} | null;
  requestPermission: () => Promise<unknown>;
  onBarcodeScanned: (result: {data: string}) => Promise<void>;
  preview: Record<string, unknown> | null;
  purchaseReference: string;
  setPurchaseReference: (value: string) => void;
  stampCount: string;
  setStampCount: (value: string) => void;
  complete: () => Promise<void>;
  reset: () => void;
}) {
  const styles=useStyles();
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.pageTitle}>{language === 'fi' ? 'Skannaa asiakkaan QR' : 'Scan customer QR'}</Text>
      {preview ? (
        <View style={styles.answer}>
          <Text style={styles.cardTitle}>{String(preview.purpose ?? '').toUpperCase()}</Text>
          <Text style={styles.body}>{String(preview.program_name ?? preview.title_en ?? preview.title_fi ?? '')}</Text>
          {preview.purpose === 'earn' ? (
            <>
              <Field accessibilityLabel={language === 'fi' ? 'Kuitin tunniste' : 'Receipt reference'} value={purchaseReference} onChangeText={setPurchaseReference} placeholder={language === 'fi' ? 'Kuitin tunniste' : 'Receipt reference'} style={styles.input} />
              <Field accessibilityLabel={language === 'fi' ? 'Leimojen määrä' : 'Stamp count'} value={stampCount} onChangeText={value => setStampCount(value.replace(/\D/g, ''))} keyboardType="number-pad" style={styles.input} />
            </>
          ) : null}
          <ActionButton title={language === 'fi' ? 'Vahvista tapahtuma' : 'Confirm transaction'} onPress={() => void complete()} />
          <ActionButton title={language === 'fi' ? 'Skannaa toinen' : 'Scan another'} secondary onPress={reset} />
        </View>
      ) : enabled ? (
        <View style={styles.cameraFrame}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{barcodeTypes: ['qr']}}
            onBarcodeScanned={result => {void onBarcodeScanned(result);}}
          />
        </View>
      ) : (
        <>
          {!permission?.granted ? <Text style={styles.body}>{translate(language, 'scanRequired')}</Text> : null}
          <ActionButton
            title={language === 'fi' ? 'Avaa QR-skanneri' : 'Open QR scanner'}
            onPress={() => {
              if (!permission?.granted) void requestPermission();
              else setEnabled(true);
            }}
          />
          {!permission?.granted ? <ActionButton title={language === 'fi' ? 'Yritä kameran käyttöoikeutta' : 'Request camera permission'} secondary onPress={() => void requestPermission()} /> : null}
        </>
      )}
    </View>
  );
}

function Metric({label, value}: {label: string; value: unknown}) {
  const styles=useStyles();
  return <View style={styles.metric}><Text style={styles.metricValue}>{String(value)}</Text><Text style={styles.muted}>{label}</Text></View>;
}

function EmptyState({text}: {text: string}) {
  const styles=useStyles();
  return <View style={styles.empty}><Text style={styles.emptyMark}>✦</Text><Text style={styles.muted}>{text}</Text></View>;
}

function Skeleton() {
  const styles=useStyles();
  const {colors}=useTheme();
  return <View style={styles.skeletonGroup}>{[0, 1, 2].map(item => <View key={item} style={styles.skeleton}><View style={styles.skeletonLine} /><View style={[styles.skeletonLine, styles.skeletonShort]} /></View>)}<ActivityIndicator color={colors.primary} /></View>;
}

function ActionButton({title, onPress, secondary = false}: {title: string; onPress: () => void; secondary?: boolean}) {
  const styles=useStyles();
  return <Pressable accessibilityRole="button" onPress={onPress} style={[styles.actionButton, secondary && styles.actionSecondary]}><Text style={[styles.actionText, secondary && styles.actionTextSecondary]}>{title}</Text></Pressable>;
}

const useStyles = themed(colors=>({
  screen: {flex: 1, backgroundColor: colors.background} as const,
  header: {paddingHorizontal: 20, paddingTop: 8, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'} as const,
  headerActions: {flexDirection: 'row', alignItems: 'center', gap: 8} as const,
  iconButton: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'} as const,
  iconText: {color: colors.primary, fontSize: 20, fontWeight: '800'} as const,
  brand: {color: colors.primary, fontSize: 20, fontWeight: '800'} as const,
  tagline: {color: colors.muted, fontSize: 12, marginTop: 3} as const,
  profileButton: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center'} as const,
  profileButtonText: {color: colors.primary, fontSize: 17, fontWeight: '800'} as const,
  scroll: {flex: 1} as const,
  content: {width:"100%",maxWidth:760,alignSelf:"center",paddingHorizontal: 18, paddingBottom: 24, gap: 14} as const,
  section: {gap: 14, paddingBottom: 20} as const,
  pageTitle: {fontSize: 28, lineHeight: 34, fontWeight: '800', color: colors.text, marginTop: 8} as const,
  sectionTitle: {fontSize: 18, color: colors.text, fontWeight: '800'} as const,
  body: {color: colors.muted, fontSize: 14, lineHeight: 21} as const,
  muted: {color: colors.muted, fontSize: 12, lineHeight: 18} as const,
  link: {color: colors.primary, fontWeight: '700', paddingVertical: 6} as const,
  card: {backgroundColor: colors.surface, borderRadius: 18, borderWidth: 1, borderColor: colors.border, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center'} as const,
  cardTitle: {color: colors.text, fontSize: 16, fontWeight: '800'} as const,
  flex: {flex: 1, gap: 4} as const,
  venueMark: {width: 46, height: 46, borderRadius: 16, backgroundColor: colors.elevated, alignItems: 'center', justifyContent: 'center'} as const,
  venueMarkText: {color: colors.primary, fontWeight: '800', fontSize: 21} as const,
  openDot: {width: 10, height: 10, backgroundColor: colors.secondary, borderRadius: 5} as const,
  input: {backgroundColor: colors.input, color: colors.text, borderWidth: 1, borderColor: colors.outline, borderRadius: 14, padding: 14, fontSize: 15} as const,
  multiline: {minHeight: 90, textAlignVertical: 'top'} as const,
  chips: {gap: 8, paddingVertical: 4} as const,
  chip: {minHeight:44,justifyContent:"center",paddingVertical: 9, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border} as const,
  chipSelected: {backgroundColor: colors.button, borderColor: colors.primary} as const,
  chipText: {color: colors.muted, fontWeight: '700'} as const,
  chipTextSelected: {color: colors.onButton} as const,
  tabBar: {backgroundColor: colors.surface, borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row', paddingHorizontal: 5, paddingVertical: 7} as const,
  tab: {flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, paddingVertical: 9} as const,
  tabActive: {backgroundColor: colors.elevated,borderBottomWidth:2,borderColor:colors.primary} as const,
  tabText: {color: colors.muted, fontSize: 11, fontWeight: '700', textAlign: 'center'} as const,
  tabTextActive: {color: colors.primary} as const,
  guestBanner: {backgroundColor: colors.elevated, borderRadius: 14, padding: 13, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'} as const,
  guestText: {color: colors.text, fontSize: 12, flex: 1, paddingRight: 8} as const,
  offline: {color: colors.warning, backgroundColor: colors.surface, padding: 9, textAlign: 'center', fontSize: 12} as const,
  errorCard: {backgroundColor: colors.surface, borderRadius: 14, padding: 14, gap: 4} as const,
  errorText: {color: colors.error, fontSize: 13, lineHeight: 19} as const,
  selectedCard: {borderColor: colors.primary, borderWidth: 2} as const,
  walletCard: {backgroundColor: colors.button, borderRadius: 20, padding: 18, gap: 12} as const,
  walletEyebrow: {color: colors.onButton, fontSize: 12, fontWeight: '700'} as const,
  walletTitle: {color: colors.onButton, fontSize: 20, fontWeight: '800'} as const,
  stampCount: {color: colors.onButton, fontSize: 17, fontWeight: '800'} as const,
  stampRow: {flexDirection: 'row', gap: 7, flexWrap: 'wrap'} as const,
  stamp: {width: 19, height: 19, borderRadius: 10, backgroundColor: colors.stamp, borderWidth: 1, borderColor: colors.stampBorder} as const,
  stampFilled: {backgroundColor: colors.stampFill, borderColor: colors.stampFill} as const,
  qrCard: {backgroundColor: colors.surface, alignItems: 'center', gap: 16, borderRadius: 20, padding: 20, marginTop: 6} as const,
  answer: {backgroundColor: colors.elevated, borderRadius: 16, padding: 16, gap: 9} as const,
  metricRow: {flexDirection: 'row', gap: 12} as const,
  metric: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 4} as const,
  metricValue: {color: colors.text, fontSize: 25, fontWeight: '800'} as const,
  note: {color: colors.warning, backgroundColor: colors.surface, borderRadius: 13, padding: 12, fontSize: 12, lineHeight: 18} as const,
  actionButton: {backgroundColor: colors.button, borderRadius: 14, minHeight: 48, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center'} as const,
  actionSecondary: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.outline} as const,
  actionText: {color: colors.onButton, fontSize: 14, fontWeight: '800'} as const,
  actionTextSecondary: {color: colors.primary} as const,
  empty: {backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, padding: 22, alignItems: 'center', gap: 10} as const,
  emptyMark: {fontSize: 24, color: colors.primary} as const,
  skeletonGroup: {gap: 10, paddingVertical: 8} as const,
  skeleton: {height: 84, backgroundColor: colors.elevated, borderRadius: 18, padding: 18, gap: 12} as const,
  skeletonLine: {height: 14, width: '58%', borderRadius: 8, backgroundColor: colors.border} as const,
  skeletonShort: {width: '32%', height: 10} as const,
  modalBackdrop: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end'} as const,
  modalCard: {width:"100%",maxWidth:600,alignSelf:"center",maxHeight:"90%", backgroundColor: colors.background, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 22, paddingBottom: 38, gap: 13} as const,
  modalHeader: {flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center'} as const,
  cameraFrame: {height: 340, overflow: 'hidden', borderRadius: 20, backgroundColor: colors.camera} as const,
  camera: {flex: 1} as const,
}));
