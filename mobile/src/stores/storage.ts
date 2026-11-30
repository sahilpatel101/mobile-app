import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** Non-secret persisted state only. Tokens NEVER go here (see api/tokenStore.ts). */
export const persistStorage = createJSONStorage(() => AsyncStorage);
