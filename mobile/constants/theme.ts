export type ThemeColors = {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  inputBg: string;
  ink: string;
  inkSecondary: string;
  muted: string;
  line: string;
  lineStrong: string;
  primary: string;
  primaryDark: string;
  primaryBright: string;
  primarySoft: string;
  primaryBorder: string;
  heroBg: string;
  heroSurface: string;
  heroBorder: string;
  heroGlowA: string;
  heroGlowB: string;
  heroText: string;
  heroSubtext: string;
  accent: string;
  accentInk: string;
  accentSoft: string;
  warning: string;
  warningSoft: string;
  warningBorder: string;
  warningText: string;
  danger: string;
  dangerSoft: string;
  dangerBorder: string;
  onPrimary: string;
  skeletonBase: string;
  skeletonHighlight: string;
  overlay: string;
  shadowColor: string;
};

export const lightPalette: ThemeColors = {
  background: '#F4F3EC',
  surface: '#FFFFFF',
  surfaceElevated: '#FAFBF7',
  surfaceMuted: '#E9EEE8',
  inputBg: '#F9FAF6',
  ink: '#102825',
  inkSecondary: '#354E4A',
  muted: '#62706B',
  line: '#DCE3DB',
  lineStrong: '#C4D0C3',
  primary: '#0F6D5E',
  primaryDark: '#094A40',
  primaryBright: '#15917D',
  primarySoft: '#DDF0EA',
  primaryBorder: '#B4DDD0',
  heroBg: '#0A3D36',
  heroSurface: '#13534A',
  heroBorder: 'rgba(255, 255, 255, 0.14)',
  heroGlowA: 'rgba(34, 184, 154, 0.24)',
  heroGlowB: 'rgba(232, 180, 91, 0.18)',
  heroText: '#FFFFFF',
  heroSubtext: '#D3E8E1',
  accent: '#E8B45B',
  accentInk: '#1A1508',
  accentSoft: '#FFF2D8',
  warning: '#995F0F',
  warningSoft: '#FFF2DB',
  warningBorder: '#ECD5A9',
  warningText: '#714911',
  danger: '#B63E33',
  dangerSoft: '#FDE8E5',
  dangerBorder: '#F2C0BA',
  onPrimary: '#FFFFFF',
  skeletonBase: '#E5EAE3',
  skeletonHighlight: '#F4F7F2',
  overlay: 'rgba(10, 26, 24, 0.48)',
  shadowColor: '#0B2823',
};

export const darkPalette: ThemeColors = {
  background: '#0B1110',
  surface: '#131C1A',
  surfaceElevated: '#1A2623',
  surfaceMuted: '#1E2C28',
  inputBg: '#0F1715',
  ink: '#EFF5F3',
  inkSecondary: '#C2D2CD',
  muted: '#8FA49D',
  line: '#23322E',
  lineStrong: '#334842',
  primary: '#2AC0A4',
  primaryDark: '#1A9881',
  primaryBright: '#47D9BD',
  primarySoft: 'rgba(42, 192, 164, 0.16)',
  primaryBorder: 'rgba(42, 192, 164, 0.34)',
  heroBg: '#0E2C26',
  heroSurface: '#163E36',
  heroBorder: '#214F45',
  heroGlowA: 'rgba(42, 192, 164, 0.26)',
  heroGlowB: 'rgba(240, 190, 101, 0.16)',
  heroText: '#F4FAF8',
  heroSubtext: '#B9D5CD',
  accent: '#F0BE65',
  accentInk: '#191306',
  accentSoft: 'rgba(240, 190, 101, 0.16)',
  warning: '#F5BC5C',
  warningSoft: 'rgba(245, 188, 92, 0.14)',
  warningBorder: 'rgba(245, 188, 92, 0.32)',
  warningText: '#F7D28E',
  danger: '#F27B70',
  dangerSoft: 'rgba(242, 123, 112, 0.15)',
  dangerBorder: 'rgba(242, 123, 112, 0.34)',
  onPrimary: '#07241F',
  skeletonBase: '#192421',
  skeletonHighlight: '#243430',
  overlay: 'rgba(0, 0, 0, 0.68)',
  shadowColor: '#000000',
};

// Kept for backwards compatibility during incremental references.
export const palette = lightPalette;

export const radii = {
  card: 22,
  control: 14,
  pill: 999,
};

export function cardShadow(colors: ThemeColors, isDark: boolean) {
  return isDark
    ? {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.34,
        shadowRadius: 16,
        elevation: 5,
      }
    : {
        shadowColor: colors.shadowColor,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.06,
        shadowRadius: 14,
        elevation: 3,
      };
}
