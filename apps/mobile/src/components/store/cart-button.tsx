import { View } from 'react-native';
import { router } from 'expo-router';
import { IconButton } from '@/components/header';
import { ShoppingBagIcon } from '@/components/icons';
import { Text } from '@/components/ui/text';
import { useCart } from '@/lib/cart-store';
import { fonts, themed, useColors } from '@/theme';

/** Cart icon with the number of items. */
export function CartButton({ onPhoto }: { onPhoto?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  const cart = useCart();
  const count = cart?.count ?? 0;
  const button = (
    <IconButton label={count ? `Cart, ${count} item${count > 1 ? 's' : ''}` : 'Cart'} onPress={() => router.push('/store/cart')}>
      <ShoppingBagIcon size={24} color={colors.text} />
      {count > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{count > 99 ? '99+' : count}</Text>
        </View>
      )}
    </IconButton>
  );
  return onPhoto ? <View style={styles.onPhoto}>{button}</View> : button;
}

const useStyles = themed((colors) => ({
  onPhoto: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  badge: { position: 'absolute', top: 0, right: -4, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.flare, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderWidth: 2, borderColor: colors.background },
  badgeText: { color: colors.onFlare, fontSize: 11, fontFamily: fonts.bold },
}));
