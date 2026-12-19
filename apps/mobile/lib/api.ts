import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';

export type ApiEnvironment = 'primary' | 'demo';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function baseUrl(environment: ApiEnvironment): string {
  if (__DEV__) {
    const host = Constants.expoConfig?.hostUri?.split(':')[0];
    const valid = (value?: string) => value && !/^(localhost|127\.|0\.0\.0\.0|::1)/i.test(value);
    const configured = environment === 'demo' ? process.env.EXPO_PUBLIC_DEMO_API_URL : process.env.EXPO_PUBLIC_API_URL_DEV;
    if (valid(host) && /^\d+\.\d+\.\d+\.\d+$/.test(host!)) {
      return 'http://' + host + (environment === 'demo' ? ':8001' : ':8000');
    }
    if (configured && valid(new URL(configured).hostname)) return configured.replace(/\/+$/, '');
    throw new ApiError('Start Expo in LAN mode and connect to the same Wi-Fi.');
  }
  if (environment === 'demo') throw new ApiError('Demo is disabled.');
  const production = process.env.EXPO_PUBLIC_APP_ENV === 'staging'
    ? process.env.EXPO_PUBLIC_API_URL_STAGING : process.env.EXPO_PUBLIC_API_URL_PRODUCTION;
  if (!production?.startsWith('https://')) {
    throw new ApiError('Secure production API is not configured.');
  }
  return production.replace(/\/+$/, '');
}

export type Tokens = {access_token: string; refresh_token: string};
const tokenKey = (environment: ApiEnvironment) =>
  'heybrighty.session.' + (__DEV__ ? 'dev' : process.env.EXPO_PUBLIC_APP_ENV === 'staging' ? 'stage' : 'prod') + '.' + environment;

export async function saveAccessToken(environment: ApiEnvironment, tokens: Tokens) {
  await SecureStore.setItemAsync(tokenKey(environment), JSON.stringify(tokens));
}

async function readTokens(environment: ApiEnvironment): Promise<Tokens | null> {
  const value = await SecureStore.getItemAsync(tokenKey(environment));
  return value ? JSON.parse(value) : null;
}

export async function readAccessToken(environment: ApiEnvironment) {
  return (await readTokens(environment))?.access_token ?? null;
}

export async function clearAccessToken(environment: ApiEnvironment) {
  await SecureStore.deleteItemAsync(tokenKey(environment));
}

const refreshing = new Map<string, Promise<string>>();
async function rotate(environment: ApiEnvironment, previous: string) {
  const current = await readTokens(environment);
  if (!current) throw new ApiError('Sign in again.', 401);
  if (current.access_token !== previous) return current.access_token;
  const pending = refreshing.get(previous);
  if (pending) return pending;
  const request = send<Tokens>('/v1/auth/refresh', {method:'POST', environment}, current.refresh_token)
    .then(async next => {
      if (await readAccessToken(environment) !== previous) throw new ApiError('Session changed.', 401);
      await saveAccessToken(environment, next);
      return next.access_token;
    }).catch(async error => {
      if (error instanceof ApiError && error.status === 401 && await readAccessToken(environment) === previous) {
        await clearAccessToken(environment);
      }
      throw error;
    }).finally(() => refreshing.delete(previous));
  refreshing.set(previous, request);
  return request;
}

type RequestOptions = {
  method?: string;
  body?: unknown;
  environment?: ApiEnvironment;
  token?: string | null;
  headers?: Record<string, string>;
};

async function send<T>(
  path: string,
  options: RequestOptions,
  token: string | null,
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${baseUrl(options.environment ?? 'primary')}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body === undefined ? {} : {'Content-Type': 'application/json'}),
        ...(token ? {Authorization: `Bearer ${token}`} : {}),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const text = await response.text();
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      throw new ApiError('The server returned an unreadable response.', response.status);
    }
    if (!response.ok) {
      const detail = payload && typeof payload === 'object' && 'detail' in payload
        ? String(payload.detail)
        : 'Request failed. Please try again.';
      throw new ApiError(detail, response.status);
    }
    return payload as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('The server took too long to respond. Check your connection and retry.');
    }
    throw new ApiError('Could not reach HeyBrighty. Check your connection and retry.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const environment = options.environment ?? 'primary';
  let token = options.token === undefined ? await readAccessToken(environment) : options.token;
  const method = options.method ?? 'GET';
  let lastError: unknown;
  const attempts = method === 'GET' ? 3 : 1;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await send<T>(path, {...options, environment}, token);
    } catch (error) {
      lastError = error;
      if (error instanceof ApiError && error.status === 401 && token) {
        token = await rotate(environment, token);
        return send<T>(path, {...options, environment}, token);
      }
      if (error instanceof ApiError && error.status && error.status < 500) throw error;
      if (attempt + 1 < attempts) {
        await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export function getApiBaseUrl(environment: ApiEnvironment = 'primary'): string {
  return baseUrl(environment);
}
