import { Text as DefaultText, View as DefaultView } from 'react-native';
import type { TextProps as NativeTextProps, ViewProps as NativeViewProps } from 'react-native';

import { useTheme } from '@/contexts/ThemeContext';

type ThemeProps = {
  lightColor?: string;
  darkColor?: string;
};

export type TextProps = ThemeProps & NativeTextProps;
export type ViewProps = ThemeProps & NativeViewProps;

export function Text(props: TextProps) {
  const { style, lightColor, darkColor, ...otherProps } = props;
  const { colors, isDark } = useTheme();
  const color = (isDark ? darkColor : lightColor) || colors.ink;
  return <DefaultText style={[{ color }, style]} {...otherProps} />;
}

export function View(props: ViewProps) {
  const { style, lightColor, darkColor, ...otherProps } = props;
  const { colors, isDark } = useTheme();
  const backgroundColor = (isDark ? darkColor : lightColor) || colors.background;
  return <DefaultView style={[{ backgroundColor }, style]} {...otherProps} />;
}
