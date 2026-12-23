import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Header } from '@/components/header';
import { LockSimpleIcon } from '@/components/icons';
import { Skeleton } from '@/components/motion/skeleton';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { peopleApi } from '@/lib/api';
import { useSession } from '@/lib/session';
import { radii, space, themed, useColors } from '@/theme';

/** Who can see what you post: everyone, or only followers you approve. */
export default function Privacy() {
  const colors = useColors();
  const styles = useStyles();
  const { user } = useSession();
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const id = user?.id;

  useEffect(() => {
    if (id) peopleApi.profile(id).then((p) => setIsPrivate(p.isPrivate), (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load this.'));
  }, [id, attempt]);

  const change = async (next: boolean) => {
    setError(null);
    setSaving(true);
    setIsPrivate(next);
    try {
      await peopleApi.setPrivacy(next);
    } catch (e) {
      setIsPrivate(!next);
      setError(e instanceof Error ? e.message : 'Couldn’t save. Try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom']}>
      <Header back title="Privacy" />
      {error && <Text variant="smallBold" style={{ color: colors.danger }} accessibilityRole="alert">{error}</Text>}
      {isPrivate === null && (error ? <Button title="Try again" variant="dark" onPress={() => { setError(null); setAttempt((n) => n + 1); }} /> : <Skeleton height={190} radius={radii.lg} />)}
      {isPrivate !== null && (
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.icon}><LockSimpleIcon size={19} color={colors.text} /></View>
            <Text variant="bodyBold" style={{ flex: 1 }}>Private account</Text>
            <Switch
              value={isPrivate}
              disabled={saving}
              onValueChange={(v) => void change(v)}
              accessibilityLabel="Private account"
              trackColor={{ false: colors.outline, true: colors.flare }}
              thumbColor={colors.white}
              ios_backgroundColor={colors.outline}
              {...({ activeThumbColor: colors.white } as object)}
            />
          </View>
          <Text variant="small" muted>
            {isPrivate
              ? 'Only followers you approve can see your posts, stories, gyms and who you follow. New people have to ask first; you’ll find their requests in Activity. People who already follow you stay.'
              : 'Everyone on BGYM can see your posts and follow you.'}
          </Text>
          <Text variant="small" muted>
            {isPrivate
              ? 'Your name, photo and comments on other people’s posts can still be seen. Your gym’s managers can see posts you make from their gym. If you turn this off, everyone waiting becomes a follower.'
              : 'Turn this on to approve who follows you and sees your posts.'}
          </Text>
        </View>
      )}
    </Screen>
  );
}

const useStyles = themed((colors) => ({
  card: { gap: space.md, backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
}));
