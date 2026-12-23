import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import type { PersonListItem } from '@bgym/shared';
import { Text } from '@/components/ui/text';
import { followState, openPerson } from '@/lib/follows';
import { radii, space, themed } from '@/theme';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';

/** Someone in a list: opens their profile, with Follow beside them. */
export function PersonRow({ person: p, note, children }: { person: PersonListItem; note?: string; children?: ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="link" accessibilityLabel={`Open ${p.name}`} onPress={() => openPerson(p.id)} style={styles.person}>
        <Avatar author={{ kind: 'member', ...p }} gym={{ name: p.name, coverUrl: null }} size={42} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyBold" numberOfLines={1}>{p.name}{p.mine ? ' (you)' : ''}</Text>
          {note && <Text variant="small" muted numberOfLines={2}>{note}</Text>}
        </View>
      </Pressable>
      {!p.mine && <FollowButton person={p} initial={followState(p)} />}
      {children}
    </View>
  );
}

const useStyles = themed((colors) => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, padding: space.md },
  person: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md },
}));
