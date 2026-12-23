import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { MagnifyingGlassIcon, XIcon } from '@/components/icons';
import { fonts, radii, themed, useColors } from '@/theme';

/** The grey search field, with a cross to clear it. */
export function SearchBox({ label, value, onChangeText, ...props }: Omit<TextInputProps, 'style' | 'value' | 'onChangeText'> & { label: string; value: string; onChangeText: (text: string) => void }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.box}>
      <MagnifyingGlassIcon size={20} color={colors.textMuted} />
      <TextInput accessibilityLabel={label} placeholder={label} placeholderTextColor={colors.textMuted} autoCorrect={false} returnKeyType="search" {...props} value={value} onChangeText={onChangeText} style={styles.input} />
      {value.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeText('')} hitSlop={12}><XIcon size={16} color={colors.textMuted} /></Pressable>}
    </View>
  );
}

const useStyles = themed((colors) => ({
  box: { height: 48, borderRadius: radii.md, backgroundColor: colors.soft, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  input: { flex: 1, height: '100%', fontFamily: fonts.regular, fontSize: 16, color: colors.text },
}));
