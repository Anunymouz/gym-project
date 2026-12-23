import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PersonListItem, SuggestedPerson } from '@bgym/shared';
import { PersonRow } from '@/components/feed/person-row';
import { Header } from '@/components/header';
import { MagnifyingGlassIcon, UsersThreeIcon, WifiSlashIcon, XIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { peopleApi } from '@/lib/api';
import { followState, followStore } from '@/lib/follows';
import { fonts, radii, space, themed, useColors } from '@/theme';

const MIN_LETTERS = 2;
type People = (PersonListItem & Partial<SuggestedPerson>)[];

/** Search for people by name; suggestions until you type. */
export default function FindPeople() {
  const colors = useColors();
  const styles = useStyles();
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(0); // an answer for something typed earlier is dropped
  const name = query.trim();
  const searching = name.length >= MIN_LETTERS;

  const load = useCallback((q: string) => {
    const request = ++latest.current;
    const asked: Promise<People> = q.length >= MIN_LETTERS ? peopleApi.search(q) : peopleApi.suggestions();
    asked.then(
      (found) => {
        if (request !== latest.current) return;
        for (const p of found) followStore.refresh(p.id, followState(p));
        setPeople(found);
        setError(null);
      },
      (e: unknown) => {
        if (request !== latest.current) return;
        setPeople(null);
        setError(e instanceof Error ? e.message : 'Couldn’t load.');
      },
    );
  }, []);
  useEffect(() => {
    load('');
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [load]);

  const again = (q: string) => {
    latest.current++;
    setPeople(null);
    setError(null);
    load(q);
  };
  const type = (text: string) => {
    const next = text.trim();
    setQuery(text);
    if (next === name) return; // only a space: whatever is on its way still counts
    if (timer.current) clearTimeout(timer.current);
    if (next.length < MIN_LETTERS && !searching) return;
    if (next.length < MIN_LETTERS) again('');
    else {
      if (!searching) {
        latest.current++;
        setPeople(null);
      }
      timer.current = setTimeout(() => load(next), 300);
    }
  };

  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      <View style={styles.head}>
        <Header title="Find people" back />
        <View style={styles.search}>
          <MagnifyingGlassIcon size={20} color={colors.textMuted} />
          <TextInput value={query} onChangeText={type} placeholder="Search by name" placeholderTextColor={colors.textMuted} style={styles.input} maxLength={60} autoCapitalize="words" autoCorrect={false} returnKeyType="search" accessibilityLabel="Search people by name" />
          {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => type('')} hitSlop={8}><XIcon size={16} color={colors.textMuted} /></Pressable>}
        </View>
      </View>
      <FlatList
        data={people ?? []}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => <PersonRow person={item} note={item.reason} />}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={!searching && !!people?.length ? <Text variant="bodyBold" accessibilityRole="header">Suggested for you</Text> : undefined}
        ListEmptyComponent={
          error ? (
            <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Couldn’t load people" body={error} action={<Button title="Try again" variant="dark" onPress={() => again(name)} />} />
          ) : !people ? (
            <View style={{ gap: space.sm }}>{[0, 1, 2].map((i) => <Skeleton key={i} height={66} radius={radii.md} />)}</View>
          ) : searching ? (
            <EmptyState icon={<MagnifyingGlassIcon size={28} color={colors.flare} weight="duotone" />} title={`No one called “${name}”`} body="Check the spelling, or try just their first or last name. People show here once they’ve joined in on BGYM." />
          ) : (
            <EmptyState icon={<UsersThreeIcon size={28} color={colors.flare} weight="duotone" />} title="No suggestions yet" body="Search for someone by name to follow them." />
          )
        }
      />
    </SafeAreaView>
  );
}

const useStyles = themed((colors) => ({
  safe: { flex: 1, backgroundColor: colors.background },
  head: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.md },
  list: { padding: space.lg, gap: space.sm },
  search: { height: 46, borderRadius: radii.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: colors.text, height: 44 },
}));
