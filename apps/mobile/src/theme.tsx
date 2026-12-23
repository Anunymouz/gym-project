import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, Platform, StyleSheet, useColorScheme, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { colors as brand } from '@bgym/shared';
import { secureStorage } from '@/lib/secure-storage';

/** The same in light and dark. */
const fixed = {
  flare: brand.flare,
  /** Text and icons on orange. */
  onFlare: '#160A05',
  /** Text and icons on photos and on `block`. */
  white: '#FFFFFF',
  onDarkMuted: 'rgba(255,255,255,0.78)',
  /** Behind sheets and pop-ups. */
  scrim: 'rgba(0,0,0,0.55)',
  star: '#F2B705',
} as const;

export interface Colors extends Record<keyof typeof fixed, string> {
  background: string;
  /** Cards, inputs and sheets. */
  surface: string;
  /** Quiet fills: search boxes, icon tiles, photos still loading. */
  soft: string;
  /** The chosen tab, on `soft`. */
  raised: string;
  text: string;
  textMuted: string;
  border: string;
  /** Outlines of things you can choose, and what isn't chosen. */
  outline: string;
  /** The chosen option, and strong buttons. */
  ink: string;
  onInk: string;
  /** Panels that are dark in both themes. */
  block: string;
  link: string;
  linkSoft: string;
  /** Orange as text: darker on white so it can be read. */
  flareText: string;
  flareSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
}

export const light: Colors = {
  ...fixed,
  background: '#FFFFFF',
  surface: '#FFFFFF',
  soft: '#F1F1F2',
  raised: '#FFFFFF',
  text: '#121212',
  textMuted: '#5F6063',
  border: '#E7E7E8',
  outline: '#B9BABD',
  ink: '#121212',
  onInk: '#FFFFFF',
  block: '#121212',
  link: '#1F5FBF',
  linkSoft: '#E9F0FA',
  flareText: '#C23A06',
  flareSoft: '#FFEDE5',
  success: '#157A3C',
  successSoft: '#E6F5EB',
  danger: '#C81E1E',
  dangerSoft: '#FDECEC',
};

export const dark: Colors = {
  ...fixed,
  background: '#111214',
  surface: '#1B1D20',
  soft: '#25282C',
  raised: '#43474D',
  text: '#F5F5F4',
  textMuted: '#A2A4A8',
  border: '#2B2E32',
  outline: '#4A4D52',
  ink: '#F5F5F4',
  onInk: '#121212',
  block: '#1F2225',
  link: '#7FB0F5',
  linkSoft: '#1A2A40',
  flareText: '#FF7A47',
  flareSoft: '#3A1D12',
  success: '#5CCB86',
  successSoft: '#14301F',
  danger: '#FF8A80',
  dangerSoft: '#3B1A1A',
};

/** Competition weight plates: people without a photo, and the week's bar on Workouts. */
export const plates = [
  { bg: '#C8102E', fg: '#FFFFFF' },
  { bg: '#1F5FBF', fg: '#FFFFFF' },
  { bg: '#F2B705', fg: '#121212' },
  { bg: '#1E7F4F', fg: '#FFFFFF' },
] as const;
/** Always the same colour for the same person. */
export const plateFor = (id: string) => plates[[...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % plates.length]!;

/** Loaded in the root layout. Big Shoulders for headings and numbers, Archivo for the rest; both have ₵. */
export const fonts = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  heading: 'BigShouldersDisplay_800ExtraBold',
  display: 'BigShouldersDisplay_900Black',
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radii = { sm: 6, md: 8, lg: 12, xl: 16, pill: 999 } as const;

// ── Light, dark, or the same as the phone ──
export type Scheme = 'light' | 'dark';
export type ThemeChoice = Scheme | 'system';
const KEY = 'bgym.appearance.v1';
const ThemeContext = createContext<{ scheme: Scheme; choice: ThemeChoice; choose: (choice: ThemeChoice) => void; ready: boolean }>({ scheme: 'light', choice: 'system', choose: () => undefined, ready: false });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const phone = useColorScheme();
  const [choice, setChoice] = useState<ThemeChoice | null>(null); // null until read from the phone
  useEffect(() => {
    secureStorage.get(KEY).then(
      (saved) => {
        const known = saved === 'light' || saved === 'dark' ? saved : 'system';
        apply(known);
        setChoice(known);
      },
      () => setChoice('system'),
    );
  }, []);
  const choose = useCallback((next: ThemeChoice) => {
    apply(next);
    setChoice(next);
    void secureStorage.set(KEY, next).catch(() => undefined);
  }, []);
  const scheme: Scheme = choice === 'light' || choice === 'dark' ? choice : phone === 'dark' ? 'dark' : 'light';
  // What shows behind screens while they slide.
  useEffect(() => void SystemUI.setBackgroundColorAsync(palettes[scheme].background).catch(() => undefined), [scheme]);
  const value = useMemo(() => ({ scheme, choice: choice ?? 'system', choose, ready: choice !== null }), [scheme, choice, choose]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** For screens that are dark whatever the theme: stories and the workout player. */
export function AlwaysDark({ children }: { children: ReactNode }) {
  const theme = useTheme();
  return (
    <ThemeContext.Provider value={{ ...theme, scheme: 'dark' }}>
      <StatusBar style="light" />
      {children}
    </ThemeContext.Provider>
  );
}

/** Pop-ups, the keyboard and date pickers follow too. */
function apply(choice: ThemeChoice) {
  if (Platform.OS !== 'web') Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

const palettes = { light, dark };
export const useTheme = () => useContext(ThemeContext);
export const useColors = (): Colors => palettes[useTheme().scheme];

type Styles<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };
/** A StyleSheet for each theme: `const useStyles = themed((colors) => ({ … }))`. */
export function themed<T extends Styles<T>>(make: (colors: Colors, scheme: Scheme) => T & Styles<any>): () => T {
  const sheets = { light: StyleSheet.create(make(light, 'light')) as T, dark: StyleSheet.create(make(dark, 'dark')) as T };
  return function useStyles() {
    return sheets[useTheme().scheme];
  };
}
