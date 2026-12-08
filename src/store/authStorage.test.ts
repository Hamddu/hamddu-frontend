import AsyncStorage from '@react-native-async-storage/async-storage';
import { getItemAsync } from 'expo-secure-store';
import { useAuthStore } from './authStore';

jest.mock('expo-secure-store');

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

afterEach(async () => {
  await useAuthStore.getState().logout();
});

test('moves an existing session to secure storage on hydration', async () => {
  const session = JSON.stringify({
    state: { accessToken: 'access', refreshToken: 'refresh', isGuest: false },
    version: 0,
  });
  await AsyncStorage.setItem('auth-storage', session);

  await useAuthStore.persist.rehydrate();

  expect(useAuthStore.getState().refreshToken).toBe('refresh');
  await expect(getItemAsync('auth-storage')).resolves.toBe(session);
  await expect(AsyncStorage.getItem('auth-storage')).resolves.toBeNull();
});

test('removes secure and legacy sessions on logout', async () => {
  useAuthStore.getState().setSession('access', 'refresh', false);
  await AsyncStorage.setItem('auth-storage', 'legacy-session');

  await useAuthStore.getState().logout();

  await expect(getItemAsync('auth-storage')).resolves.toBeNull();
  await expect(AsyncStorage.getItem('auth-storage')).resolves.toBeNull();
});
