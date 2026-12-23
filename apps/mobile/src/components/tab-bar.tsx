import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Text } from '@/components/ui/text';
import { fonts, themed, useColors } from '@/theme';

/** The menu sits below the screens, so they only need a little room at the end of a list. */
export const useTabBarSpace = () => 12;

/** The five sections, along the bottom of the screen. The open one is filled in. */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const colors = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  return (
    <View role="tablist" style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key]!;
        const focused = index === state.index;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const color = focused ? colors.text : colors.textMuted;
        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            void Haptics.selectionAsync();
            navigateToTab(route.key);
          }
        };
        return (
          <Pressable
            key={route.key}
            role="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={`${label}, tab, ${index + 1} of ${state.routes.length}`}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.tab}
          >
            {options.tabBarIcon?.({ focused, color, size: 24 })}
            <Text numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color, fontSize: 11, lineHeight: 14, fontFamily: focused ? fonts.bold : fonts.medium }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = themed((colors) => ({
  bar: { flexDirection: 'row', backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 3 },
}));
