import { getWarsawMonday } from './rotation.ts';

export type UserRole = 'member' | 'admin';

export type AvatarKey = 'cat' | 'dog' | 'bunny' | 'fox' | 'bear' | 'owl';

export type ZoneIconKey = 'utensils' | 'bath' | 'sparkles' | 'sofa' | 'bed' | 'trash' | 'home';

export const AVATAR_OPTIONS: ReadonlyArray<{
  key: AvatarKey;
  label: string;
  accentColor: string;
}> = [
  { key: 'cat', label: 'Kotek', accentColor: '#c2593f' },
  { key: 'fox', label: 'Lisek', accentColor: '#d97706' },
  { key: 'dog', label: 'Piesek', accentColor: '#25708a' },
  { key: 'bunny', label: 'Królik', accentColor: '#7c4da8' },
  { key: 'bear', label: 'Miś', accentColor: '#3e6f63' },
  { key: 'owl', label: 'Sówka', accentColor: '#9d2c68' },
] as const;

export const ZONE_ICON_OPTIONS: ReadonlyArray<{
  key: ZoneIconKey;
  label: string;
  defaultColor: string;
}> = [
  { key: 'utensils', label: 'Kuchnia / Jadalnia', defaultColor: '#b84a39' },
  { key: 'bath', label: 'Łazienka / Toaleta', defaultColor: '#1d647c' },
  { key: 'sparkles', label: 'Korytarz / Ogólne', defaultColor: '#573d8e' },
  { key: 'sofa', label: 'Salon / Pokój dzienny', defaultColor: '#2a7b62' },
  { key: 'bed', label: 'Sypialnia / Pokój', defaultColor: '#9d2c68' },
  { key: 'trash', label: 'Śmieci / Gospodarcze', defaultColor: '#8c5332' },
  { key: 'home', label: 'Balkon / Ogród / Inne', defaultColor: '#3b6998' },
] as const;

/**
 * Szablony pustych stref (wyłącznie nazwa + ikona + kolor, ZERO predefiniowanych zadań!).
 * Ułatwiają dodanie pustej strefy jednym kliknięciem przez administratora domu.
 */
export const EMPTY_ZONE_TEMPLATES: ReadonlyArray<{
  name: string;
  subtitle: string;
  iconKey: ZoneIconKey;
  accentColor: string;
}> = [
  {
    name: 'Kuchnia',
    subtitle: 'Blaty, zlew i sprzęty kuchenne',
    iconKey: 'utensils',
    accentColor: '#b84a39',
  },
  {
    name: 'Łazienka',
    subtitle: 'Armatura, prysznic i lustro',
    iconKey: 'bath',
    accentColor: '#1d647c',
  },
  {
    name: 'Części wspólne',
    subtitle: 'Przedpokój, podłogi i porządek ogólny',
    iconKey: 'sparkles',
    accentColor: '#573d8e',
  },
  {
    name: 'Salon',
    subtitle: 'Stolik, półki i odkurzanie strefy dziennej',
    iconKey: 'sofa',
    accentColor: '#2a7b62',
  },
] as const;

export interface ThemeColors {
  brandPrimary: string;
  secondaryAccent: string;
  tertiaryAccent: string;
}

export const DEFAULT_THEME_COLORS: ThemeColors = {
  brandPrimary: '#b84a39',
  secondaryAccent: '#1d647c',
  tertiaryAccent: '#573d8e',
};

export interface ThemePreset {
  id: string;
  name: string;
  colors: ThemeColors;
}

export const THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'classic',
    name: 'Klasyczny pastel',
    colors: { ...DEFAULT_THEME_COLORS },
  },
  {
    id: 'spring',
    name: 'Wiosenna łąka',
    colors: {
      brandPrimary: '#1f7a66',
      secondaryAccent: '#c95c38',
      tertiaryAccent: '#7c4da8',
    },
  },
  {
    id: 'latte',
    name: 'Ciepłe latte',
    colors: {
      brandPrimary: '#8c5332',
      secondaryAccent: '#3e6f63',
      tertiaryAccent: '#6b4973',
    },
  },
  {
    id: 'berry',
    name: 'Jagodowy sorbet',
    colors: {
      brandPrimary: '#9d2c68',
      secondaryAccent: '#2667a8',
      tertiaryAccent: '#5b3cc4',
    },
  },
] as const;

export function getDefaultAnchorWeekStart(now: Date = new Date()): string {
  return getWarsawMonday(now);
}
