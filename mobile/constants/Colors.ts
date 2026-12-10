import { darkPalette, lightPalette } from '@/constants/theme';

export default {
  light: {
    text: lightPalette.ink,
    background: lightPalette.background,
    tint: lightPalette.primary,
    tabIconDefault: lightPalette.muted,
    tabIconSelected: lightPalette.primary,
  },
  dark: {
    text: darkPalette.ink,
    background: darkPalette.background,
    tint: darkPalette.primary,
    tabIconDefault: darkPalette.muted,
    tabIconSelected: darkPalette.primary,
  },
};
