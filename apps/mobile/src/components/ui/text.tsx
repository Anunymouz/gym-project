import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { fonts, useColors } from '@/theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyBold' | 'small' | 'smallBold' | 'label';

const variants: Record<Variant, TextStyle> = {
  display: { fontFamily: fonts.display, fontSize: 38, lineHeight: 42 },
  title: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38 },
  heading: { fontFamily: fonts.heading, fontSize: 23, lineHeight: 28 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodyBold: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  smallBold: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
};

export function Text({ variant = 'body', muted, style, ...props }: TextProps & { variant?: Variant; muted?: boolean }) {
  const colors = useColors();
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...props}
      style={[{ color: muted ? colors.textMuted : colors.text }, variants[variant], style]}
    />
  );
}
