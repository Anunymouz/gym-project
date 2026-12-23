import { Pressable, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Header } from '@/components/header';
import { CheckIcon } from '@/components/icons';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { space, themed, useColors, useTheme, type ThemeChoice } from '@/theme';

export const THEME_LABELS: Record<ThemeChoice, string> = { system: 'Same as phone', light: 'Light', dark: 'Dark' };

/** Me → Appearance: light, dark, or whatever the phone is set to. */
export default function AppearanceScreen() {
  const colors = useColors();
  const styles = useStyles();
  const { choice, choose } = useTheme();
  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Header back title="Appearance" />
      <View accessibilityRole="radiogroup">
        {(Object.keys(THEME_LABELS) as ThemeChoice[]).map((option) => (
          <Pressable key={option} accessibilityRole="radio" accessibilityState={{ checked: choice === option }} onPress={() => { void Haptics.selectionAsync(); choose(option); }} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text variant="bodyBold">{THEME_LABELS[option]}</Text>
              {option === 'system' && <Text variant="small" muted>Changes when your phone does</Text>}
            </View>
            {choice === option && <CheckIcon size={22} color={colors.flareText} weight="bold" />}
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 64, borderBottomWidth: 1, borderBottomColor: colors.border },
}));
