import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BRAND } from './brand';

export interface DynamicTenantTheme {
  brandName?: string;
  orgName?: string;
  primaryColor?: string;
  accentColor?: string;
  preset?: string;
}

export interface StudySafetyConfig {
  mode: 'anonymous_popup' | 'clinical_alert';
  crisisTitle_en?: string;
  crisisBody_en?: string;
  crisisTitle_fi?: string;
  crisisBody_fi?: string;
  crisisPhone?: string;
}

interface ThemeContextValue {
  brandName: string;
  orgName: string;
  primaryColor: string;
  accentColor: string;
  safetyConfig: StudySafetyConfig;
  applyStudyTheme: (
    theme?: DynamicTenantTheme | null,
    safety?: StudySafetyConfig | null
  ) => Promise<void>;
  resetTheme: () => Promise<void>;
}

const THEME_STORAGE_KEY = 'ema_dynamic_theme';
const SAFETY_STORAGE_KEY = 'ema_study_safety_config';

const DEFAULT_SAFETY: StudySafetyConfig = {
  mode: 'anonymous_popup',
  crisisTitle_en: 'Support is available right now',
  crisisBody_en:
    'If you are feeling overwhelmed or unsafe, please contact emergency or crisis support immediately.',
  crisisTitle_fi: 'Tukea on saatavilla heti',
  crisisBody_fi:
    'Jos olosi on erittäin kuormittunut tai turvaton, ota heti yhteyttä kriisiapuun tai hätänumeroon.',
  crisisPhone: '09 2525 0111 / 112',
};

const ThemeContext = createContext<ThemeContextValue>({
  brandName: BRAND.appName,
  orgName: BRAND.organizationName,
  primaryColor: BRAND.colors.sageDeep,
  accentColor: BRAND.colors.sage,
  safetyConfig: DEFAULT_SAFETY,
  applyStudyTheme: async () => {},
  resetTheme: async () => {},
});

export const useTenantTheme = () => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<DynamicTenantTheme>({});
  const [safetyConfig, setSafetyConfig] = useState<StudySafetyConfig>(DEFAULT_SAFETY);

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(THEME_STORAGE_KEY),
      AsyncStorage.getItem(SAFETY_STORAGE_KEY),
    ])
      .then(([rawTheme, rawSafety]) => {
        if (rawTheme) setTheme(JSON.parse(rawTheme));
        if (rawSafety) setSafetyConfig({ ...DEFAULT_SAFETY, ...JSON.parse(rawSafety) });
      })
      .catch(() => {});
  }, []);

  const applyStudyTheme = useCallback(async (
    nextTheme?: DynamicTenantTheme | null,
    nextSafety?: StudySafetyConfig | null
  ) => {
    if (nextTheme && Object.keys(nextTheme).length > 0) {
      const serialized = JSON.stringify(nextTheme);
      setTheme((prev) => (JSON.stringify(prev) === serialized ? prev : nextTheme));
      await AsyncStorage.setItem(THEME_STORAGE_KEY, serialized).catch(() => {});
    }
    if (nextSafety && Object.keys(nextSafety).length > 0) {
      const merged = { ...DEFAULT_SAFETY, ...nextSafety };
      const serialized = JSON.stringify(merged);
      setSafetyConfig((prev) => (JSON.stringify(prev) === serialized ? prev : merged));
      await AsyncStorage.setItem(SAFETY_STORAGE_KEY, serialized).catch(() => {});
    }
  }, []);

  const resetTheme = useCallback(async () => {
    setTheme({});
    setSafetyConfig(DEFAULT_SAFETY);
    await AsyncStorage.multiRemove([THEME_STORAGE_KEY, SAFETY_STORAGE_KEY]).catch(() => {});
  }, []);

  const value = useMemo(
    () => ({
      brandName: theme.brandName || BRAND.appName,
      orgName: theme.orgName || BRAND.organizationName,
      primaryColor: theme.primaryColor || BRAND.colors.sageDeep,
      accentColor: theme.accentColor || BRAND.colors.sage,
      safetyConfig,
      applyStudyTheme,
      resetTheme,
    }),
    [theme, safetyConfig, applyStudyTheme, resetTheme]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}
