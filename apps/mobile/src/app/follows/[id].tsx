import { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PeoplePage, PersonListItem } from '@bgym/shared';
import { ActionSheet } from '@/components/feed/action-sheet';
import { Avatar } from '@/components/feed/avatar';
import { FollowButton } from '@/components/feed/follow-button';
import { Header } from '@/components/header';
import { DotsThreeIcon, UserMinusIcon, UsersThreeIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Segment } from '@/components/ui/segment';
import { Text } from '@/components/ui/text';
import { peopleApi } from '@/lib/api';
import { followState, followStore, openPerson } from '@/lib/follows';
import { useSession } from '@/lib/session';
import { colors, radii, space } from '@/theme';

type Show = 'followers' | 'following';
const TABS = [{ value: 'followers', label: 'Followers' }, { value: 'following', label: 'Following' }] as const;

/** Who follows someone, and who they follow. */
export default function Follows() {
  const params = useLocalSearchParams<{ id: string; show?: Show }>();
  const [show, setShow] = useState<Show>(params.show === 'following' ? 'following' : 'followers');
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.head}>
        <Header title={show === 'followers' ? 'Followers' : 'Following'} back />
        <Segment options={TABS} value={show} onChange={setShow} />
      </View>
      <People key={show} id={params.id} show={show} />
    </SafeAreaView>
  );
}

function People({ id, show }: { id: string; show: Show }) {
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
            <EmptyState icon={<UsersThreeIcon size={28} color={colors.flare} weight="duotone" />} title={show === 'followers' ? 'No followers yet' : 'Not following anyone yet'} body={show === 'followers' ? 'People who follow this profile show here.' : 'Tap Follow on a post to see that person’s stories on Home.'} />
          )
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable accessibilityRole="link" accessibilityLabel={`Open ${item.name}`} onPress={() => openPerson(item.id)} style={styles.person}>
              <Avatar author={{ kind: 'member', ...item }} gym={{ name: item.name, coverUrl: null }} size={42} />
              <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={1}>{item.name}{item.mine ? ' (you)' : ''}</Text>
            </Pressable>
            {!item.mine && <FollowButton person={item} initial={followState(item)} />}
            {mine && show === 'followers' && (
              <Pressable accessibilityRole="button" accessibilityLabel={`More options for ${item.name}`} hitSlop={10} onPress={() => setMenu(item)}>
                <DotsThreeIcon size={22} color={colors.textMuted} weight="bold" />
              </Pressable>
            )}
          </View>
        )}
      />
      <ActionSheet visible={!!menu} title={menu ? `${menu.name} won’t be told.` : undefined} actions={menu ? [{ label: `Remove ${menu.name} as a follower`, destructive: true, icon: <UserMinusIcon size={22} color={colors.danger} />, onPress: () => void remove(menu) }] : []} onClose={() => setMenu(null)} />
    </>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  head: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  list: { padding: space.lg, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.white, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
});
