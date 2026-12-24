import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { GymFollowState, StaffPost, StaffStory } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { FeedManager } from '@/components/gym/feed-manager';
import { StoriesManager } from '@/components/gym/stories-manager';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { canManagePlans, getCurrentGym } from '@/lib/session.server';

export const metadata: Metadata = { title: sectionTitle('gym', 'feed') };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Feed />
    </Suspense>
  );
}

async function Feed() {
  const gym = await getCurrentGym();
  if (!gym) return null;
  const live = gym.status === 'active';
  const [posts, stories, follow] = await Promise.all([
    api<StaffPost[]>(`/v1/staff/gyms/${gym.id}/posts`),
    api<StaffStory[]>(`/v1/staff/gyms/${gym.id}/stories`),
    live ? api<GymFollowState>(`/v1/gyms/${gym.slug}/follow`) : null,
  ]);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Feed" subtitle={`${follow ? `${follow.followers} ${follow.followers === 1 ? 'person follows' : 'people follow'} your gym in the app. ` : ''}Everyone on BGYM can see your posts.`} />
      <StoriesManager initial={stories} canPost={canManagePlans(gym)} />
      <FeedManager initial={posts} canPost={canManagePlans(gym)} gymName={gym.name} />
    </div>
  );
}
