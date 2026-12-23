import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PeoplePage, PersonListItem } from '@bgym/shared';
import { ActionSheet } from '@/components/feed/action-sheet';
import { PersonRow } from '@/components/feed/person-row';
import { Header } from '@/components/header';
import { DotsThreeIcon, UserMinusIcon, UsersThreeIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterTabs } from '@/components/ui/filter-tabs';
import { Text } from '@/components/ui/text';
import { peopleApi } from '@/lib/api';
import { followState, followStore } from '@/lib/follows';
import { useSession } from '@/lib/session';
import { radii, space, themed, useColors } from '@/theme';

type Show = 'followers' | 'following';
const TABS = [{ value: 'followers', label: 'Followers' }, { value: 'following', label: 'Following' }] as const;

/** Who follows someone, and who they follow. */
export default function Follows() {
  const styles = useStyles();
  const params = useLocalSearchParams<{ id: string; show?: Show }>();
  const [show, setShow] = useState<Show>(params.show === 'following' ? 'following' : 'followers');
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.head}>
        <Header title={show === 'followers' ? 'Followers' : 'Following'} back />
        <FilterTabs tabs options={TABS} value={show} onChange={setShow} />
      </View>
      <People key={show} id={params.id} show={show} />
    </SafeAreaView>
  );
}

function People({ id, show }: { id: string; show: Show }) {
  const colors = useColors();
  const styles = useStyles();
  const [page, setPage] = useState<PeoplePage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<PersonListItem | null>(null);
  const busy = useRef(false);
  const { user } = useSession();
  const mine = user?.id === id;
  useEffect(() => {
    peopleApi.list(id, show).then((p) => {
      for (const x of p.people) followStore.refresh(x.id, followState(x));
      setPage(p);
    }, (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load.'));
  }, [id, show]);
  const more = async () => {
    if (!page?.nextCursor || busy.current) return;
    busy.current = true;
    const next = await peopleApi.list(id, show, page.nextCursor).catch(() => null);
    busy.current = false;
    if (next) setPage((p) => ({ people: [...(p?.people ?? []), ...next.people.filter((n) => !p?.people.some((x) => x.id === n.id))], nextCursor: next.nextCursor }));
  };
  const remove = (p: PersonListItem) =>
    peopleApi.removeFollower(p.id).then(
      () => setPage((l) => l && { ...l, people: l.people.filter((x) => x.id !== p.id) }),
      () => Alert.alert('Couldn’t remove', 'Try again.'),
    );
  return (
    <>
      <FlatList
        data={page?.people ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        onEndReached={() => void more()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          error ? (
            <Text style={{ color: colors.danger }}>{error}</Text>
          ) : !page ? (
            <View style={{ gap: space.md }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={64} radius={radii.md} />)}</View>
          ) : (
            <EmptyState icon={<UsersThreeIcon size={28} color={colors.flare} weight="duotone" />} title={show === 'followers' ? 'No followers yet' : 'Not following anyone yet'} body={show === 'followers' ? 'People who follow this profile show here.' : mine ? 'Follow people to see their stories on Home.' : 'People they follow show here.'} action={mine && show === 'following' ? <Button title="Find people" onPress={() => router.push('/find-people')} /> : undefined} />
          )
        }
        renderItem={({ item }) => (
          <PersonRow person={item}>
            {mine && show === 'followers' && (
              <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${item.name}`} hitSlop={10} onPress={() => setMenu(item)}>
                <DotsThreeIcon size={22} color={colors.textMuted} weight="bold" />
              </Pressable>
            )}
          </PersonRow>
        )}
      />
      <ActionSheet visible={!!menu} title={menu ? `${menu.name} won’t be told.` : undefined} actions={menu ? [{ label: `Remove ${menu.name} as a follower`, destructive: true, icon: <UserMinusIcon size={22} color={colors.danger} />, onPress: () => void remove(menu) }] : []} onClose={() => setMenu(null)} />
    </>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  head: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: space.xl },
}));
