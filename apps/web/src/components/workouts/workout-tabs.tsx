import { Tabs } from '@/components/ui/tabs';

const TABS = [
  { href: '/admin/workouts', label: 'Workouts' },
  { href: '/admin/workouts/exercises', label: 'Exercise library' },
] as const;

/** Sections of the Workouts area in the admin dashboard. */
export function WorkoutTabs({ current }: { current: (typeof TABS)[number]['href'] }) {
  return <Tabs label="Workouts" items={TABS} current={current} />;
}
