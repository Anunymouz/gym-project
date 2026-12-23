import { Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { formatGhs, pesewas, type ProductCard } from '@bgym/shared';
import { RatingBadge, ratingLabel } from '@/components/reviews/stars';
import { Text } from '@/components/ui/text';
import { fonts, radii, space, themed, useColors } from '@/theme';

const ghs = (p: number) => formatGhs(pesewas(p));
export const onSale = (p: ProductCard) => !!p.compareAtPricePesewas && p.compareAtPricePesewas > p.pricePesewas;
const labelFor = (p: ProductCard) => `${p.title}, ${ghs(p.pricePesewas)}${onSale(p) ? `, was ${ghs(p.compareAtPricePesewas!)}` : ''}${p.inStock ? '' : ', sold out'}${p.rating ? `. ${ratingLabel(p.rating)}` : ''}`;
const open = (p: ProductCard) => router.push({ pathname: '/store/product/[id]', params: { id: p.id } });

/** Something on sale, from edge to edge at the top of the store. */
export function ProductDeal({ product: p }: { product: ProductCard }) {
  const colors = useColors();
  const styles = useStyles();
  const image = p.imageUrl ?? p.thumbUrl;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`On sale: ${labelFor(p)}`} onPress={() => open(p)} style={({ pressed }) => [styles.deal, pressed && { opacity: 0.92 }]}>
      <Image source={image ? { uri: image } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.85)']} locations={[0.3, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ flex: 1 }}>
        <Text variant="title" style={{ color: colors.white }} numberOfLines={2}>{p.title}</Text>
        <Text style={{ color: colors.onDarkMuted, textDecorationLine: 'line-through' }}>{ghs(p.compareAtPricePesewas!)}</Text>
      </View>
      <View style={styles.dealPrice}><Text variant="heading" style={{ color: colors.onFlare }}>{ghs(p.pricePesewas)}</Text></View>
    </Pressable>
  );
}

/** A product in the store grid: photo, name, price (with the "was" price when on sale). */
export function ProductTile({ product: p, width }: { product: ProductCard; width: number }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={labelFor(p)} onPress={() => open(p)} style={({ pressed }) => [{ width }, pressed && { opacity: 0.8 }]}>
      <View style={styles.photo}>
        <Image source={p.thumbUrl ? { uri: p.thumbUrl } : undefined} style={{ width, height: width }} contentFit="cover" transition={200} />
        {onSale(p) && <View style={styles.sale}><Text style={styles.saleText}>Sale</Text></View>}
        {!p.inStock && <View style={styles.soldOut}><Text variant="smallBold" style={{ color: colors.white }}>Sold out</Text></View>}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: space.sm }}>
        <Text variant="heading">{ghs(p.pricePesewas)}</Text>
        {onSale(p) && <Text variant="small" muted style={{ textDecorationLine: 'line-through' }}>{ghs(p.compareAtPricePesewas!)}</Text>}
      </View>
      <Text numberOfLines={2}>{p.title}</Text>
      {p.brand && <Text variant="small" muted numberOfLines={1}>{p.brand}</Text>}
      <RatingBadge rating={p.rating} />
    </Pressable>
  );
}

const useStyles = themed((colors) => ({
  deal: { height: 250, flexDirection: 'row', alignItems: 'flex-end', gap: space.md, padding: space.lg, backgroundColor: colors.block },
  dealPrice: { backgroundColor: colors.flare, borderRadius: radii.md, paddingHorizontal: 14, paddingVertical: 8 },
  photo: { borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.soft },
  sale: { position: 'absolute', top: 8, left: 8, backgroundColor: colors.flare, borderRadius: radii.sm, paddingHorizontal: 8, paddingVertical: 3 },
  saleText: { color: colors.onFlare, fontSize: 12, lineHeight: 16, fontFamily: fonts.bold },
  soldOut: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.65)', paddingVertical: 6, alignItems: 'center' },
}));
