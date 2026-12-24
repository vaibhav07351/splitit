/**
 * Colour palettes. Every UI colour comes from a Palette via `useStyles` / `usePalette`,
 * so a theme switch repaints the whole app.
 *
 * Token meanings:
 * - bg / bgElevated: screen background / headers, tab bar, sheets
 * - card / cardRaised / cardHighlight: panels, pressed or raised panels, primary-tinted panel
 * - text / textMuted / textFaint: body copy, secondary copy, hints and placeholders
 * - primary / primarySoft / onPrimary: main action colour, its tint background, text on it
 * - primaryLine: a thin decorative line in the primary colour (the home timeline)
 * - owe / oweSoft: "you owe" amounts and their tint (never shown by colour alone: always a label)
 * - owed / owedSoft: "you get back" amounts and their tint
 * - chart: categorical series colours for spending charts, in order
 */
export type ThemeId = 'light' | 'dark';

export interface Palette {
  id: ThemeId;
  isDark: boolean;
  bg: string;
  bgElevated: string;
  card: string;
  cardRaised: string;
  cardHighlight: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textFaint: string;
  primary: string;
  primarySoft: string;
  primaryLine: string;
  onPrimary: string;
  owe: string;
  oweSoft: string;
  owed: string;
  owedSoft: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  info: string;
  overlay: string;
  /** Heavy dim behind a spotlight (app tour): the lit element must be the only thing to read. */
  scrim: string;
  chartTrack: string;
  chart: readonly string[];
}

const light: Palette = {
  id: 'light',
  isDark: false,
  bg: '#F6F7F8',
  bgElevated: '#FFFFFF',
  card: '#FFFFFF',
  cardRaised: '#EEF0F2',
  cardHighlight: '#E6F2F0',
  border: 'rgba(31, 35, 40, 0.12)',
  borderStrong: '#0F766E',
  text: '#1F2328',
  textMuted: '#4F5661',
  textFaint: '#5B616B',
  // Deep teal: white text on it and teal text on the page both reach 4.5:1 (WCAG AA).
  primary: '#0F766E',
  primarySoft: '#E6F2F0',
  primaryLine: '#BFD9D5',
  onPrimary: '#FFFFFF',
  owe: '#8A4B14',
  oweSoft: '#FDF1E7',
  owed: '#0B5A54',
  owedSoft: '#E6F2F0',
  success: '#1E7F52',
  successSoft: 'rgba(30, 127, 82, 0.12)',
  danger: '#C2362A',
  dangerSoft: 'rgba(194, 54, 42, 0.10)',
  warning: '#A86200',
  info: '#1F63B8',
  overlay: 'rgba(15, 18, 22, 0.45)',
  scrim: 'rgba(15, 18, 22, 0.72)',
  chartTrack: 'rgba(31, 35, 40, 0.08)',
  chart: ['#0F766E', '#3E8FD0', '#D07A2E', '#7C5CC4', '#C2457E', '#6B7A3A'],
};

const dark: Palette = {
  id: 'dark',
  isDark: true,
  bg: '#0F1513',
  bgElevated: '#161D1B',
  card: 'rgba(255, 255, 255, 0.05)',
  cardRaised: 'rgba(255, 255, 255, 0.09)',
  cardHighlight: 'rgba(45, 212, 191, 0.12)',
  border: 'rgba(255, 255, 255, 0.10)',
  borderStrong: 'rgba(45, 212, 191, 0.55)',
  text: '#EEF2F1',
  textMuted: '#A7B0AE',
  textFaint: '#8A9593',
  primary: '#2DD4BF',
  primarySoft: 'rgba(45, 212, 191, 0.14)',
  primaryLine: 'rgba(45, 212, 191, 0.30)',
  onPrimary: '#04201C',
  owe: '#F5A65B',
  oweSoft: 'rgba(245, 166, 91, 0.14)',
  owed: '#5EEAD4',
  owedSoft: 'rgba(94, 234, 212, 0.12)',
  success: '#4ADE9A',
  successSoft: 'rgba(74, 222, 154, 0.14)',
  danger: '#FF7A6B',
  dangerSoft: 'rgba(255, 122, 107, 0.15)',
  warning: '#FFB547',
  info: '#7DB7FF',
  overlay: 'rgba(0, 0, 0, 0.6)',
  scrim: 'rgba(0, 0, 0, 0.82)',
  chartTrack: 'rgba(255, 255, 255, 0.10)',
  chart: ['#2DD4BF', '#7DB7FF', '#F5A65B', '#B9A2FF', '#F48FB1', '#B5C46A'],
};

export const PALETTES: Record<ThemeId, Palette> = { light, dark };
