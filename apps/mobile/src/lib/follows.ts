import { useSyncExternalStore } from 'react';
import { router } from 'expo-router';
import { communityApi } from './api';
import { feedEvents } from './feed-events';
import { storyStore } from './story-store';

export type FollowState = 'none' | 'requested' | 'following';
export const followState = (p: { followedByMe: boolean; requestedByMe: boolean }): FollowState => (p.followedByMe ? 'following' : p.requestedByMe ? 'requested' : 'none');

/**
 * People and gyms (by id) you've followed or unfollowed since opening the app, so every post, list and profile
 * showing them changes together (the server's answer is used until then).
 */
const changed = new Map<string, FollowState>();
const listeners = new Set<() => void>();

export const followStore = {
  set(userId: string, state: FollowState) {
    changed.set(userId, state);
    for (const l of listeners) l();
  },
  /** A fresh answer from the server: they may have confirmed (or declined) your request since. */
  refresh(userId: string, state: FollowState) {
    if (changed.has(userId) && changed.get(userId) !== state) followStore.set(userId, state);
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

export function useFollowState(userId: string, fromServer: FollowState): FollowState {
  const value = () => changed.get(userId) ?? fromServer;
  return useSyncExternalStore(followStore.subscribe, value, value);
}

export const openPerson = (id: string) => router.push({ pathname: '/person/[id]', params: { id } });

/** Blocks someone and clears them from what's on screen. The server also ends following, both ways. */
export async function blockPerson(userId: string): Promise<void> {
  await communityApi.block(userId);
  storyStore.removeAuthor(userId);
  followStore.set(userId, 'none');
  feedEvents.blocked(userId);
}
