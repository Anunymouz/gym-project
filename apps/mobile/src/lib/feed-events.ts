import type { FeedPost } from '@bgym/shared';

/** Tells Home about a post made in the composer (it appears at the top) or someone blocked (their posts go), without a reload. */
const posted = new Set<(post: FeedPost) => void>();
const blocked = new Set<(userId: string) => void>();
export const feedEvents = {
  posted(post: FeedPost) {
    for (const l of posted) l(post);
  },
  onPosted(fn: (post: FeedPost) => void): () => void {
    posted.add(fn);
    return () => posted.delete(fn);
  },
  blocked(userId: string) {
    for (const l of blocked) l(userId);
  },
  onBlocked(fn: (userId: string) => void): () => void {
    blocked.add(fn);
    return () => blocked.delete(fn);
  },
};
