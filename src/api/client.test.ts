import AsyncStorage from '@react-native-async-storage/async-storage';
import axios, { AxiosError, AxiosHeaders } from 'axios';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import { useAuthStore } from '../store/authStore';
import { authStorage } from '../store/authStorage';
import { apiClient } from './client';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('expo-secure-store');

const AUTH_STORAGE_KEY = 'auth-storage';
const originalApiAdapter = apiClient.defaults.adapter;
const originalAxiosAdapter = axios.defaults.adapter;

type Deferred<T> = {
  readonly promise: Promise<T>;
  readonly resolve: (value: T) => void;
};

function deferred<T>(): Deferred<T> {
  let resolveValue = (_value: T): void => undefined;
  const promise = new Promise<T>((resolve) => {
    resolveValue = resolve;
  });
  return { promise, resolve: resolveValue };
}

function response<T>(config: InternalAxiosRequestConfig, data: T): AxiosResponse<T> {
  return {
    config,
    data,
    headers: new AxiosHeaders(),
    status: 200,
    statusText: 'OK',
  };
}

function unauthorized(config: InternalAxiosRequestConfig): AxiosError {
  return new AxiosError(
    'Unauthorized',
    AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    {
      config,
      data: {},
      headers: new AxiosHeaders(),
      status: 401,
      statusText: 'Unauthorized',
    },
  );
}

function refreshFailure(
  config: InternalAxiosRequestConfig,
  status: number | undefined,
  code: string,
): AxiosError {
  const errorResponse = status === undefined
    ? undefined
    : {
        config,
        data: {},
        headers: new AxiosHeaders(),
        status,
        statusText: 'Refresh failed',
      };
  return new AxiosError('Refresh failed', code, config, undefined, errorResponse);
}

function installAdapter(adapter: AxiosAdapter): void {
  apiClient.defaults.adapter = adapter;
  axios.defaults.adapter = adapter;
}

describe('apiClient authentication', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useAuthStore.setState({
      accessToken: null,
      isGuest: false,
      refreshToken: null,
      surveyRequired: false,
    });
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalApiAdapter;
    axios.defaults.adapter = originalAxiosAdapter;
  });

  test('adds the current access token to an authenticated request', async () => {
    // Given a persisted authenticated session and an HTTP adapter that echoes request auth
    useAuthStore.getState().setSession('access-token', 'refresh-token', false);
    installAdapter(async (config) =>
      response(config, { authorization: config.headers.get('Authorization') }),
    );

    // When a protected request is sent
    const result = await apiClient.get<{ readonly authorization: string }>('/protected');

    // Then the adapter observes the current bearer token on the request
    expect(result.data).toEqual({ authorization: 'Bearer access-token' });
  });

  test('retries the original request with tokens returned by a successful refresh', async () => {
    // Given a stale authenticated session whose refresh endpoint rotates both tokens
    useAuthStore.getState().setSession('stale-access', 'stale-refresh', false);
    installAdapter(async (config) => {
      if (config.url?.endsWith('/api/auth/refresh')) {
        return response(config, {
          accessToken: 'fresh-access',
          refreshToken: 'fresh-refresh',
        });
      }
      if (config.headers.get('Authorization') === 'Bearer stale-access') {
        throw unauthorized(config);
      }
      return response(config, { authorization: config.headers.get('Authorization') });
    });

    // When the protected request receives 401 and completes the refresh flow
    const result = await apiClient.get<{ readonly authorization: string }>('/protected');

    // Then the original operation succeeds with the new token and the session is rotated
    expect(result.data).toEqual({ authorization: 'Bearer fresh-access' });
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
    });
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toContain('fresh-access');
  });

  test('shares one refresh across concurrent authenticated 401 responses', async () => {
    // Given two protected requests fail together while a single refresh is held in flight
    useAuthStore.getState().setSession('stale-access', 'stale-refresh', false);
    const releaseUnauthorized = deferred<void>();
    const twoRequestsStarted = deferred<void>();
    const refreshStarted = deferred<void>();
    const refreshData = deferred<{
      readonly accessToken: string;
      readonly refreshToken: string;
    }>();
    let staleRequestCount = 0;
    let refreshRequestCount = 0;
    installAdapter(async (config) => {
      if (config.url?.endsWith('/api/auth/refresh')) {
        refreshRequestCount += 1;
        refreshStarted.resolve();
        return response(config, await refreshData.promise);
      }
      if (config.headers.get('Authorization') === 'Bearer stale-access') {
        staleRequestCount += 1;
        if (staleRequestCount === 2) twoRequestsStarted.resolve();
        await releaseUnauthorized.promise;
        throw unauthorized(config);
      }
      return response(config, {
        authorization: config.headers.get('Authorization'),
        url: config.url,
      });
    });

    // When both 401 responses are released before refresh succeeds
    const operations = Promise.all([
      apiClient.get<{ readonly authorization: string; readonly url: string }>('/first'),
      apiClient.get<{ readonly authorization: string; readonly url: string }>('/second'),
    ]);
    await twoRequestsStarted.promise;
    releaseUnauthorized.resolve();
    await refreshStarted.promise;
    refreshData.resolve({ accessToken: 'fresh-access', refreshToken: 'fresh-refresh' });
    const results = await operations;

    // Then one refresh serves both successful retries with the new token
    expect(refreshRequestCount).toBe(1);
    expect(results.map(({ data }) => data)).toEqual([
      { authorization: 'Bearer fresh-access', url: '/first' },
      { authorization: 'Bearer fresh-access', url: '/second' },
    ]);
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'fresh-access',
      refreshToken: 'fresh-refresh',
    });
  });

  test.each([401, 403])('clears the session when refresh is rejected with %i', async (status) => {
    // Given an authenticated request whose refresh credential is explicitly rejected
    useAuthStore.getState().setSession('stale-access', 'stale-refresh', false);
    installAdapter(async (config) => {
      if (config.url?.endsWith('/api/auth/refresh')) {
        throw refreshFailure(config, status, AxiosError.ERR_BAD_REQUEST);
      }
      throw unauthorized(config);
    });

    // When the original operation enters the refresh path
    const operation = apiClient.get('/protected');

    // Then the original 401 is rejected and the persisted session is removed
    await expect(operation).rejects.toMatchObject({ response: { status: 401 } });
    expect(useAuthStore.getState()).toMatchObject({ accessToken: null, refreshToken: null });
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toBeNull();
  });

  test('preserves persisted credentials when refresh returns a malformed 200 response', async () => {
    // Given a protected request whose refresh endpoint succeeds without an access token
    useAuthStore.getState().setSession('stale-access', 'stale-refresh', false);
    let protectedRequestCount = 0;
    installAdapter(async (config) => {
      if (config.url?.endsWith('/api/auth/refresh')) {
        return response(config, { unexpected: true });
      }
      protectedRequestCount += 1;
      throw unauthorized(config);
    });

    // When the original operation enters refresh-response parsing
    const operation = apiClient.get('/protected');

    // Then it rejects without retrying or destroying the persisted session
    await expect(operation).rejects.toMatchObject({
      config: { url: '/protected' },
      response: { status: 401 },
    });
    expect(protectedRequestCount).toBe(1);
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'stale-access',
      refreshToken: 'stale-refresh',
    });
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toContain('stale-access');
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toContain('stale-refresh');
  });

  test.each([
    { code: AxiosError.ERR_NETWORK, name: 'network error', status: undefined },
    { code: AxiosError.ECONNABORTED, name: 'timeout', status: undefined },
    { code: AxiosError.ERR_BAD_RESPONSE, name: 'server 5xx', status: 503 },
  ] as const)('preserves persisted credentials after a refresh $name', async ({ code, status }) => {
    // Given an authenticated request whose refresh fails without rejecting credentials
    useAuthStore.getState().setSession('stale-access', 'stale-refresh', false);
    installAdapter(async (config) => {
      if (config.url?.endsWith('/api/auth/refresh')) {
        throw refreshFailure(config, status, code);
      }
      throw unauthorized(config);
    });

    // When the original operation enters the refresh path
    const operation = apiClient.get('/protected');

    // Then the original operation rejects while memory and persisted credentials remain intact
    await expect(operation).rejects.toMatchObject({
      config: { url: '/protected' },
      response: { status: 401 },
    });
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'stale-access',
      refreshToken: 'stale-refresh',
    });
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toContain('stale-access');
    await expect(authStorage.getItem(AUTH_STORAGE_KEY)).resolves.toContain('stale-refresh');
  });
});
