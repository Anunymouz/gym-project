import { useEffect, useReducer, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import Animated, { FadeIn, FadeInDown, FadeInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ExerciseMedia, WorkoutDetail, WorkoutStats } from '@bgym/shared';
import { ArrowLeftIcon, CaretDownIcon, CheckIcon, PauseIcon, PlayIcon, SkipForwardIcon, WifiSlashIcon, XIcon } from '@/components/icons';
import { OrbitLoader } from '@/components/motion/orbit-loader';
import { SuccessCheck } from '@/components/motion/success-check';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Text } from '@/components/ui/text';
import { seconds } from '@/components/workouts/step-summary';
import { workoutsApi } from '@/lib/api';
import { buildPhases, elapsedSec, leftMs, playerReducer, startPlayer, type PlayerState } from '@/lib/workout-player';
import { AlwaysDark, dark as colors, fonts, plates, radii, space } from '@/theme';

const EFFORT = ['Easy', 'Steady', 'Hard', 'Very hard', 'All out'] as const;
/** Rests turn the whole screen plate blue, so you can tell from across the room. */
const REST = plates[1].bg;
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

/** Follow a workout step by step: demo, sets and reps or a timer, rests, then a summary. */
export default function Player() {
  return <AlwaysDark><PlayerContent /></AlwaysDark>;
}

function PlayerContent() {
  // Keep the screen on while following along (no warning where the browser won't allow it).
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [w, setW] = useState<WorkoutDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void workoutsApi.detail(id).then(
      (d) => (d.locked ? setError('Join any gym on BGYM to unlock this workout.') : setW(d)),
      (e: unknown) => setError(e instanceof Error ? e.message : 'Couldn’t load this workout.'),
    );
  }, [id]);

  if (error) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + 60, padding: space.lg }]}>
        <EmptyState icon={<WifiSlashIcon size={28} color={colors.flare} weight="duotone" />} title="Can’t start this workout" body={error} action={<Button title="Back" variant="dark" onPress={() => router.back()} />} />
      </View>
    );
  }
  if (!w) {
    return (
      <View style={[styles.screen, styles.center]}>
        <OrbitLoader />
      </View>
    );
  }
  return <Session workout={w} />;
}

const begin = (w: WorkoutDetail) => startPlayer(buildPhases(w.steps), Date.now());

function Session({ workout: w }: { workout: WorkoutDetail }) {
  const insets = useSafeAreaInsets();
  const [state, dispatch] = useReducer(playerReducer, w, begin);
  const [quitting, setQuitting] = useState(false);
  const [howTo, setHowTo] = useState(false);

  // The clock: a few ticks a second while the workout runs.
  const running = !state.paused && !state.finishedAt;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => dispatch({ type: 'tick', now: Date.now() }), 200);
    return () => clearInterval(t);
  }, [running]);

  // A buzz on each new phase, and a tick for each of the last three seconds.
  const finished = !!state.finishedAt;
  useEffect(() => {
    void Haptics.notificationAsync(finished ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
  }, [state.i, finished]);
  const secLeft = leftMs(state);
  const shownSec = secLeft != null ? Math.ceil(secLeft / 1000) : null;
  useEffect(() => {
    if (shownSec != null && shownSec > 0 && shownSec <= 3) void Haptics.selectionAsync();
  }, [shownSec]);

  if (state.finishedAt) return <Finished workout={w} state={state} />;

  const phase = state.phases[state.i]!;
  const step = w.steps[phase.kind === 'rest' ? phase.nextStep : phase.step]!;
  const stepNo = (phase.kind === 'rest' ? phase.nextStep : phase.step) + 1;
  const total = phase.seconds;
  const fraction = total && secLeft != null ? secLeft / (total * 1000) : null;

  const resting = phase.kind === 'rest';
  const small = !!step.exercise.media; // leaves room for the demo
  const muted = resting ? colors.white : colors.onDarkMuted;
  const amount = step.reps ? `${step.reps} reps` : step.durationSec ? seconds(step.durationSec) : '';

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }, resting && { backgroundColor: REST }]}>
      {/* Top: close, progress through the exercises, workout clock */}
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="End workout" hitSlop={8} onPress={() => { dispatch({ type: 'pause', now: Date.now() }); setQuitting(true); }} style={styles.close}>
          <XIcon size={24} color={colors.white} />
        </Pressable>
        <View style={styles.progress} accessible accessibilityLabel={`Exercise ${stepNo} of ${w.steps.length}`}>
          {w.steps.map((_, i) => (
            <View key={i} style={[styles.segment, { backgroundColor: state.completed.includes(i) ? (resting ? colors.white : colors.flare) : i === stepNo - 1 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.2)' }]} />
          ))}
        </View>
        <Text style={styles.clock} accessibilityLabel={`${elapsedSec(state)} seconds so far`}>{clock(elapsedSec(state))}</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {step.exercise.media && (
          <Animated.View key={`m-${step.exercise.id}`} entering={FadeIn.duration(300)}>
            <Demo media={step.exercise.media} name={step.exercise.name} dimmed={resting} />
          </Animated.View>
        )}

        <Animated.View key={`p-${state.i}`} entering={FadeInUp.duration(320)} style={styles.now}>
          <Text variant="heading" style={{ color: resting ? colors.white : colors.flareText }}>{resting ? 'Rest' : phase.kind === 'ready' ? 'Get ready' : phase.sets > 1 ? `Set ${phase.set} of ${phase.sets}` : `Exercise ${stepNo} of ${w.steps.length}`}</Text>
          {!resting && <Text variant={small ? 'title' : 'display'} style={{ color: colors.white }}>{step.exercise.name}</Text>}

          {phase.kind === 'work' && !phase.seconds ? (
            <View style={styles.reps} accessible accessibilityLabel={`${step.reps} reps`}>
              <Text maxFontSizeMultiplier={1} style={[styles.big, small && styles.bigSmall]}>{step.reps}</Text>
              <Text variant="title" style={{ color: colors.white }}>reps</Text>
            </View>
          ) : (
            <Countdown fraction={fraction ?? 0} label={shownSec != null ? clock(shownSec) : ''} tone={resting ? colors.white : colors.flare} paused={state.paused} small={small} />
          )}

          {resting && (
            <View style={{ gap: 2, marginTop: space.md }}>
              <Text style={{ color: muted }}>Next</Text>
              <Text variant="title" style={{ color: colors.white }}>{step.exercise.name}</Text>
              <Text style={{ color: muted }}>{phase.nextSet > 1 ? `Set ${phase.nextSet} of ${step.sets ?? 1}` : step.sets && step.sets > 1 ? `${step.sets} sets` : '1 set'}{amount && `, ${amount}`}</Text>
            </View>
          )}
          {step.notes && <Text style={{ color: muted }}>{step.notes}</Text>}
        </Animated.View>

        {!resting && step.exercise.instructions && step.exercise.instructions.length > 0 && (
          <View style={styles.howTo}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: howTo }} onPress={() => setHowTo((v) => !v)} style={styles.howToHead}>
              <Text variant="bodyBold" style={{ color: colors.white, flex: 1 }}>How to do it</Text>
              <View style={{ transform: [{ rotate: howTo ? '180deg' : '0deg' }] }}><CaretDownIcon size={20} color={colors.white} /></View>
            </Pressable>
            {howTo && (
              <Animated.View entering={FadeInDown.duration(220)} style={{ gap: space.md, paddingBottom: space.lg }}>
                {step.exercise.instructions.map((line, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: space.md }}>
                    <Text variant="heading" style={styles.howToNo}>{i + 1}</Text>
                    <Text style={{ color: colors.white, flex: 1 }}>{line}</Text>
                  </View>
                ))}
                {step.exercise.tips?.map((tip, i) => (
                  <Text key={`t${i}`} style={{ color: colors.onDarkMuted }}>Tip: {tip}</Text>
                ))}
              </Animated.View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Controls */}
      <View style={[styles.controls, { paddingBottom: insets.bottom + space.lg }]}>
        {resting && (
          <Pressable accessibilityRole="button" accessibilityLabel="Add 15 seconds of rest" onPress={() => dispatch({ type: 'addRest', seconds: 15 })} style={styles.more}>
            <Text variant="bodyBold" style={{ color: colors.white }}>Add 15 seconds</Text>
          </Pressable>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Previous set" disabled={state.i === 0} onPress={() => dispatch({ type: 'back', now: Date.now() })} style={[styles.side, state.i === 0 && { opacity: 0.35 }]}>
            <ArrowLeftIcon size={26} color={colors.white} />
          </Pressable>
          {phase.kind === 'work' && !phase.seconds ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Set done" onPress={() => dispatch({ type: 'next', now: Date.now() })} style={({ pressed }) => [styles.main, pressed && { opacity: 0.88 }]}>
              <CheckIcon size={24} color={colors.onFlare} weight="bold" />
              <Text variant="heading" style={{ color: colors.onFlare }}>Done</Text>
            </Pressable>
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={state.paused ? 'Resume' : 'Pause'} onPress={() => dispatch({ type: state.paused ? 'resume' : 'pause', now: Date.now() })} style={({ pressed }) => [styles.main, resting && { backgroundColor: colors.white }, pressed && { opacity: 0.88 }]}>
              {state.paused ? <PlayIcon size={24} color={colors.onFlare} weight="fill" /> : <PauseIcon size={24} color={colors.onFlare} weight="fill" />}
              <Text variant="heading" style={{ color: colors.onFlare }}>{state.paused ? 'Resume' : 'Pause'}</Text>
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel={resting ? 'Skip rest' : 'Skip'} onPress={() => dispatch({ type: 'next', now: Date.now() })} style={styles.side}>
            <SkipForwardIcon size={26} color={colors.white} />
          </Pressable>
        </View>
      </View>

      {quitting && (
        <Animated.View entering={FadeIn.duration(180)} style={styles.overlay}>
          <Animated.View entering={FadeInUp.duration(240)} style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
            <Text variant="title">End this workout?</Text>
            <Text muted>{state.completed.length > 0 ? `You’ve finished ${state.completed.length} of ${w.steps.length} exercises. Save it to keep your streak going.` : 'Nothing’s finished yet, so there’s nothing to save.'}</Text>
            {state.completed.length > 0 && <Button title="Save what I did" onPress={() => { setQuitting(false); dispatch({ type: 'finish', now: Date.now() }); }} />}
            <Button title="Keep going" variant="dark" onPress={() => { setQuitting(false); dispatch({ type: 'resume', now: Date.now() }); }} />
            <Button title={state.completed.length > 0 ? 'Quit without saving' : 'Quit'} variant="secondary" onPress={() => router.back()} />
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}

/** The exercise demo: our own video (looped, muted), a photo or an imported animation. */
function Demo({ media, name, dimmed }: { media: ExerciseMedia; name: string; dimmed: boolean }) {
  return (
    <View style={[styles.demo, dimmed && { opacity: 0.55 }]}>
      {media.type === 'video' ? (
        <DemoVideo url={media.url} />
      ) : (
        <Image source={{ uri: media.url }} style={StyleSheet.absoluteFill} contentFit="contain" transition={200} accessibilityLabel={`${name} demo`} />
      )}
    </View>
  );
}

function DemoVideo({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} />;
}

/** Time left in big numbers, readable from the floor, over a bar that empties. */
function Countdown({ fraction, label, tone, paused, small }: { fraction: number; label: string; tone: string; paused: boolean; small: boolean }) {
  return (
    <View style={{ gap: space.sm }} accessible accessibilityRole="timer" accessibilityLabel={`${label} left${paused ? ', paused' : ''}`}>
      <Text maxFontSizeMultiplier={1} style={[styles.big, small && styles.bigSmall, paused && { opacity: 0.5 }]}>{label}</Text>
      <View style={styles.track}><View style={[styles.fill, { backgroundColor: tone, width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }]} /></View>
    </View>
  );
}

/** Well done: time, exercises, how hard it felt, then save to history. */
function Finished({ workout, state }: { workout: WorkoutDetail; state: PlayerState }) {
  const insets = useSafeAreaInsets();
  const [effort, setEffort] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<WorkoutStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const duration = elapsedSec(state);
  const done = state.completed.length;
  const sent = useRef(false);

  const save = () => {
    if (sent.current) return;
    sent.current = true;
    setSaving(true);
    setError(null);
    workoutsApi
      .complete(workout.id, { durationSec: duration, exercisesCompleted: done, ...(effort && { effort }) })
      .then(
        (s) => {
          setSaved(s);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        },
        (e: unknown) => {
          sent.current = false;
          setError(e instanceof Error ? e.message : 'Couldn’t save. Check your connection and try again.');
        },
      )
      .finally(() => setSaving(false));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + space.lg }} showsVerticalScrollIndicator={false}>
      <View style={[styles.cover, { paddingTop: insets.top + space.xxl }]}>
        <Image source={workout.coverUrl ? { uri: workout.coverUrl } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
        <LinearGradient colors={['rgba(17,18,20,0.2)', colors.background]} style={StyleSheet.absoluteFill} />
        <View style={{ alignSelf: 'flex-start' }}><SuccessCheck size={56} /></View>
        <Animated.View entering={FadeInUp.delay(200).duration(400)}>
          <Text variant="display" style={styles.doneTitle}>{done === workout.steps.length ? 'Workout done!' : 'Good effort!'}</Text>
          <Text style={{ color: colors.white }}>{workout.title}</Text>
        </Animated.View>
      </View>

      <View style={styles.after}>
        <Animated.View entering={FadeInUp.delay(320).duration(400)} style={styles.summary}>
          <Summary value={clock(duration)} label="time" />
          <Summary value={`${done}/${workout.steps.length}`} label="exercises" />
          {saved && <Summary value={String(saved.streakDays)} label="day streak" />}
        </Animated.View>

        {!saved ? (
          <Animated.View entering={FadeInUp.delay(420).duration(400)} style={styles.rate}>
            <Text variant="heading" style={{ color: colors.white }}>How hard was it?</Text>
            <View style={styles.effort} accessibilityRole="radiogroup">
              {EFFORT.map((label, i) => (
                <Pressable key={label} accessibilityRole="radio" accessibilityState={{ checked: effort === i + 1 }} accessibilityLabel={label} onPress={() => { void Haptics.selectionAsync(); setEffort(i + 1); }} style={[styles.effortItem, effort === i + 1 && styles.effortOn]}>
                  <Text variant="heading" style={{ color: effort === i + 1 ? colors.onInk : colors.white }}>{i + 1}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={{ color: effort ? colors.white : colors.onDarkMuted }}>{effort ? EFFORT[effort - 1] : '1 is easy, 5 is all out'}</Text>
            <View style={{ marginTop: 'auto', gap: space.sm }}>
              {error && <Text variant="smallBold" accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
              <Button title="Save workout" loading={saving} onPress={save} />
              <Button title="Don’t save" variant="secondary" onPress={() => router.back()} />
            </View>
          </Animated.View>
        ) : (
          <Animated.View entering={FadeInUp.duration(400)} style={styles.rate}>
            <Text variant="heading" style={{ color: colors.white }}>{saved.thisWeek === 1 ? 'Your first workout this week. Nice start.' : `That’s ${saved.thisWeek} workouts this week.`}</Text>
            <View style={{ marginTop: 'auto' }}><Button title="Done" onPress={() => router.back()} /></View>
          </Animated.View>
        )}
      </View>
    </ScrollView>
  );
}

function Summary({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text variant="display" style={{ color: colors.white }}>{value}</Text>
      <Text variant="small" style={{ color: colors.onDarkMuted }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg },
  close: { width: 40, height: 44, alignItems: 'flex-start', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'row', gap: 4 },
  segment: { flex: 1, height: 4, borderRadius: 2 },
  clock: { fontFamily: fonts.bold, fontSize: 15, color: colors.white, fontVariant: ['tabular-nums'], minWidth: 44, textAlign: 'right' },
  content: { flexGrow: 1, justifyContent: 'center', paddingBottom: space.lg },
  demo: { aspectRatio: 16 / 10, overflow: 'hidden', backgroundColor: colors.soft, marginTop: space.sm },
  now: { padding: space.lg, gap: space.xs },
  big: { fontFamily: fonts.display, fontSize: 148, lineHeight: 156, color: colors.white, fontVariant: ['tabular-nums'] },
  bigSmall: { fontSize: 96, lineHeight: 102 },
  reps: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  track: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  howTo: { marginHorizontal: space.lg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  howToHead: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  howToNo: { color: colors.flareText, width: 20 },
  controls: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.sm },
  side: { width: 56, height: 64, alignItems: 'center', justifyContent: 'center' },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, height: 64, borderRadius: radii.md, backgroundColor: colors.flare },
  more: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: space.xl, gap: space.md },
  cover: { minHeight: 320, justifyContent: 'flex-end', padding: space.lg, gap: space.md },
  doneTitle: { color: colors.white, fontSize: 52, lineHeight: 56 },
  after: { flex: 1, paddingHorizontal: space.lg, gap: space.xl },
  summary: { flexDirection: 'row', gap: space.md },
  rate: { flex: 1, gap: space.md },
  effort: { flexDirection: 'row', gap: space.sm },
  effortItem: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.outline },
  effortOn: { backgroundColor: colors.ink, borderColor: colors.ink },
});
