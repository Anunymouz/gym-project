import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import type { SuggestedPerson } from '@bgym/shared';
import { Text } from '@/components/ui/text';
import { followState, openPerson } from '@/lib/follows';
import { radii, space, themed, useColors } from '@/theme';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';

/** "People to follow", between posts on Home. */
export function SuggestionsStrip({ people }: { people: SuggestedPerson[] }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={{ gap: space.sm, paddingBottom: space.xl }}>
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>People to follow</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="See everyone suggested" hitSlop={10} onPress={() => router.push('/find-people')}>
          <Text variant="smallBold" style={{ color: colors.link }}>See all</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.list}>
        {people.map((p) => (
          <View key={p.id} style={styles.card}>
            <Pressable accessibilityRole="link" accessibilityLabel={`Open ${p.name}. ${p.reason}`} onPress={() => openPerson(p.id)} style={styles.person}>
              <Avatar author={{ kind: 'member', ...p }} gym={{ name: p.name, coverUrl: null }} size={56} />
              <Text variant="smallBold" numberOfLines={1}>{p.name}</Text>
              <Text variant="small" muted numberOfLines={2} style={styles.reason}>{p.reason}</Text>
            </Pressable>
            <FollowButton person={p} initial={followState(p)} />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const useStyles = themed((colors) => ({
  head: { flexDirection: 'row', alignItems: 'center' },
  bleed: { marginHorizontal: -space.lg },
  list: { paddingHorizontal: space.lg, gap: space.sm },
  card: { width: 156, gap: space.md, backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.md },
  person: { flex: 1, alignItems: 'center', gap: 4 },
  reason: { textAlign: 'center' },
}));
