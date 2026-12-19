import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {Tokens, ApiEnvironment, apiRequest, clearAccessToken, readAccessToken, saveAccessToken} from './api';
import {Language} from './i18n';

export type Account = {
  id: string;
  email: string;
  is_admin:boolean;
  profile: {display_name: string; language: Language};
};

export type Business = {published:boolean; id: string; name: string; role: 'owner' | 'manager' | 'staff'};

type SessionValue = {
  account: Account | null;
  businesses: Business[];
  language: Language;
  environment: ApiEnvironment;
  loading: boolean;
  restoreError: boolean;
  setLanguage: (language: Language) => Promise<void>;
  acceptToken: (token: Tokens, environment?: ApiEnvironment) => Promise<void>;
  refreshAccount: () => Promise<void>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({children}: React.PropsWithChildren) {
  const [account, setAccount] = useState<Account | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [language, updateLanguage] = useState<Language>('fi');
  const [environment, setEnvironment] = useState<ApiEnvironment>('primary');
  const [loading, setLoading] = useState(true);
  const [restoreError, setRestoreError] = useState(false);

  const loadAccount = useCallback(async (env: ApiEnvironment) => {
    const user = await apiRequest<Account>('/v1/me', {environment: env});
    const businessList = await apiRequest<Business[]>('/v1/businesses', {environment: env});
    setRestoreError(false);
    setAccount(user);
    setBusinesses(businessList);
    updateLanguage(user.profile.language);
    setEnvironment(env);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const savedLanguage = await AsyncStorage.getItem('heybrighty.language');
      if (active && (savedLanguage === 'fi' || savedLanguage === 'en')) updateLanguage(savedLanguage);
      const restore = async (env: ApiEnvironment): Promise<'restored' | 'missing' | 'invalid' | 'unavailable'> => {
        const token = await readAccessToken(env);
        if (!token) return 'missing';
        try {
          await loadAccount(env);
          return 'restored';
        } catch (error) {
          if (error && typeof error === 'object' && 'status' in error && error.status === 401) {
            await clearAccessToken(env);
            return 'invalid';
          }
          setEnvironment(env);
          setRestoreError(true);
          return 'unavailable';
        }
      };
      const primary = await restore('primary');
      if (__DEV__ && active && (primary === 'missing' || primary === 'invalid')) await restore('demo');
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [loadAccount]);

  const setLanguage = useCallback(async (value: Language) => {
    updateLanguage(value);
    await AsyncStorage.setItem('heybrighty.language', value);
    if (account) {
      await apiRequest('/v1/me/preferences', {
        method: 'PATCH',
        body: {language: value, time_zone: 'Europe/Helsinki'},
        environment,
      });
    }
  }, [account, environment]);

  const acceptToken = useCallback(async (token: Tokens, env: ApiEnvironment = 'primary') => {
    const otherEnvironment: ApiEnvironment = env === 'primary' ? 'demo' : 'primary';
    await clearAccessToken(otherEnvironment);
    await saveAccessToken(env, token);
    setRestoreError(false);
    await loadAccount(env);
  }, [loadAccount]);

  const refreshAccount = useCallback(async () => loadAccount(environment), [environment, loadAccount]);

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/v1/auth/logout', {method: 'POST', environment});
    } finally {
      await clearAccessToken(environment);
      setAccount(null);
      setBusinesses([]);
      setEnvironment('primary');
    }
  }, [environment]);

  const value = useMemo(() => ({
    account, businesses, language, environment, loading, restoreError,
    setLanguage, acceptToken, refreshAccount, signOut,
  }), [account, businesses, language, environment, loading, restoreError, setLanguage, acceptToken, refreshAccount, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession must be used inside SessionProvider');
  return context;
}
