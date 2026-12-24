import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, RefreshControl, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ProductCard, StoreCategory } from '@bgym/shared';
import { Header } from '@/components/header';
import { StorefrontIcon, WifiSlashIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { CartButton } from '@/components/store/cart-button';
import { onSale, ProductDeal, ProductTile } from '@/components/store/product-tile';
import { useTabBarSpace } from '@/components/tab-bar';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { SearchBox } from '@/components/ui/search-box';
import { storeApi } from '@/lib/api';
import { radii, space, useColors } from '@/theme';

/** The BGYM Store: browse by category or search. No gym needed to shop. */
export default function Store() {
  const colors = useColors();
  const { width } = useWindowDimensions();
  const tabSpace = useTabBarSpace();
  const tile = (Math.min(width, 640) - space.lg * 2 - space.md) / 2;
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [category, setCategory] = useState<string | undefined>();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<ProductCard[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const loadingMore = useRef(false);
  const search = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async (cat: string | undefined, q: string) => {
    try {
      const page = await storeApi.products({ category: cat, q: q.trim() || undefined });
      setProducts(page.products);
      setCursor(page.nextCursor);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load the store.');
    }
  }, []);

  useEffect(() => {
    storeApi.categories().then(setCategories, () => undefined);
    storeApi.products({}).then(
      (page) => {
        setProducts(page.products);
        setCursor(page.nextCursor);
      },
      (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load the store.'),
    );
  }, []);

  const pick = (slug: string | undefined) => {
    setCategory(slug);
    setProducts(null);
    void load(slug, query);
  };
  const onSearch = (text: string) => {
    setQuery(text);
    if (search.current) clearTimeout(search.current);
    search.current = setTimeout(() => void load(category, text), 300);
  };
  const more = async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const page = await storeApi.products({ category, q: query.trim() || undefined, cursor });
      setProducts((l) => [...(l ?? []), ...page.products.filter((p) => !l?.some((x) => x.id === p.id))]);
      setCursor(page.nextCursor);
    } finally {
      loadingMore.current = false;
    }
  };

  // Something on sale leads the front page. It isn't repeated in the grid.
  const deal = !category && !query ? products?.find((p) => p.inStock && onSale(p)) : undefined;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={products?.filter((p) => p.id !== deal?.id) ?? []}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: tabSpace + space.md, gap: space.xl }}
        ListHeaderComponent={
          <View style={{ gap: space.md, paddingTop: space.sm }}>
            <Header title="Store" right={<CartButton />} />
            <SearchBox label="Search the store" placeholder="Search protein, dumbbells…" value={query} onChangeText={onSearch} />
            <FilterTabs options={[{ value: null, label: 'All' }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]} value={category ?? null} onChange={(slug) => pick(slug ?? undefined)} />
            {deal && <View style={{ marginHorizontal: -space.lg }}><ProductDeal product={deal} /></View>}
            {!products && !error && (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>{[0, 1, 2, 3].map((i) => <Skeleton key={i} width={tile} height={tile + 80} radius={radii.md} />)}</View>
            )}
            {error && <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load the store" body={error} />}
            {products?.length === 0 && <EmptyState icon={<StorefrontIcon size={28} color={colors.flare} weight="duotone" />} title={query ? 'Nothing matches' : 'Nothing here yet'} body={query ? 'Try another word, or browse a category.' : 'New products are on their way.'} />}
          </View>
        }
        renderItem={({ item }) => <ProductTile product={item} width={tile} />}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(category, query).finally(() => setRefreshing(false)); }} tintColor={colors.flare} />}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
}
