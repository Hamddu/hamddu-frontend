import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export const AUTH_STORAGE_KEY = 'auth-storage';
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let pending: Promise<unknown> = Promise.resolve();

function enqueue<T>(operation: () => Promise<T>): Promise<T> {
  const result = pending.then(operation);
  pending = result.catch(() => undefined);
  return result;
}

export const authStorage = {
  getItem: (key: string) => enqueue(async () => {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return null;
    }
    const current = await SecureStore.getItemAsync(key);
    if (current != null) {
      await AsyncStorage.removeItem(key);
      return current;
    }
    const legacy = await AsyncStorage.getItem(key);
    if (legacy != null) {
      await SecureStore.setItemAsync(key, legacy, options);
      await AsyncStorage.removeItem(key);
    }
    return legacy;
  }),
  setItem: (key: string, value: string) => enqueue(async () => {
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(key, value, options);
  }),
  removeItem: (key: string) => enqueue(async () => {
    await AsyncStorage.removeItem(key);
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(key);
  }),
};
