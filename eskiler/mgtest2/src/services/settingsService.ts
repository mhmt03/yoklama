import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_APP_SETTINGS = 'mgtest_app_default_settings';

export interface AppDefaultSettings {
  defaultSoruMetniAyriMi: boolean;
  defaultSikkarAyriMi: boolean;
  defaultUstBilgi: string;
  defaultAltBilgi: string;
  defaultLogoBase64: string | null;
}

export const DEFAULT_APP_SETTINGS: AppDefaultSettings = {
  defaultSoruMetniAyriMi: false,
  defaultSikkarAyriMi: false,
  defaultUstBilgi: '',
  defaultAltBilgi: '',
  defaultLogoBase64: null,
};

export async function getAppSettings(): Promise<AppDefaultSettings> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_APP_SETTINGS);
    if (!raw) return { ...DEFAULT_APP_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      defaultSoruMetniAyriMi: !!parsed.defaultSoruMetniAyriMi,
      defaultSikkarAyriMi: !!parsed.defaultSikkarAyriMi,
      defaultUstBilgi: typeof parsed.defaultUstBilgi === 'string' ? parsed.defaultUstBilgi : '',
      defaultAltBilgi: typeof parsed.defaultAltBilgi === 'string' ? parsed.defaultAltBilgi : '',
      defaultLogoBase64: typeof parsed.defaultLogoBase64 === 'string' ? parsed.defaultLogoBase64 : null,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function saveAppSettings(settings: AppDefaultSettings): Promise<void> {
  await AsyncStorage.setItem(STORAGE_APP_SETTINGS, JSON.stringify(settings));
}

