import { useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import { communityApi } from './api';
import { feedEvents } from './feed-events';
import { storyStore } from './story-store';

/**
 * Who you've followed or unfollowed since opening the app, so every post, list and profile
 * showing that person changes together (the server's answer is used until then).
 */
const changed = new Map<string, boolean>();
const listeners = new Set<() => void>();

export const followStore = {
  set(userId: string, following: boolean) {
    changed.set(userId, following);
    for (const l of listeners) l();
  },
  /** On sign-out. Quietly: Home would otherwise reload stories without a session. */
  clear() {
    changed.clear();
  },
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function useFollowing(userId: string, fromServer: boolean): boolean {
  const value = () => changed.get(userId) ?? fromServer;
  return useSyncExternalStore(followStore.subscribe, value, value);
}

export const openPerson = (id: string) => router.push({ pathname: '/person/[id]', params: { id } });

/** Blocks someone and clears them from what's on screen. The server also ends following, both ways. */
export async function blockPerson(userId: string): Promise<void> {
  await communityApi.block(userId);
  storyStore.removeAuthor(userId);
  followStore.set(userId, false);
  feedEvents.blocked(userId);
}
