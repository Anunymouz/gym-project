'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { reportSchema, reviewReplySchema, type ReceivedReviews, type ReportReason } from '@bgym/shared';
import { api, ApiError } from '@/lib/api.server';

/*
 * Reviews in the gym, trainer, partner and BGYM store dashboards. The API checks on every call
 * that the review is about something the signed-in person runs.
 */
const id = z.uuid();
const sourceSchema = z.discriminatedUnion('kind', [z.object({ kind: z.literal('gym'), gymId: id }), z.object({ kind: z.enum(['trainer', 'partner', 'own']) })]);
export type ReviewSource = z.infer<typeof sourceSchema>;

const PATH = { trainer: '/v1/trainer/reviews', partner: '/v1/partner/reviews', own: '/v1/admin/store/own/reviews' } as const;

export async function loadReviews(source: ReviewSource, cursor: string): Promise<{ data?: ReceivedReviews; error?: string }> {
  const s = sourceSchema.safeParse(source);
  if (!s.success) return { error: 'Something went wrong.' };
  const path = s.data.kind === 'gym' ? `/v1/staff/gyms/${s.data.gymId}/reviews` : PATH[s.data.kind];
  try {
    return { data: await api<ReceivedReviews>(`${path}?cursor=${encodeURIComponent(cursor)}`) };
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : 'Something went wrong. Try again.' };
  }
}

async function run(reviewId: string, path: string, init: RequestInit): Promise<{ error?: string }> {
  const review = id.safeParse(reviewId);
  if (!review.success) return { error: 'Review not found.' };
  try {
    await api<unknown>(`/v1/reviews/${review.data}/${path}`, init);
  } catch (err) {
    return { error: err instanceof ApiError ? err.message : 'Something went wrong. Try again.' };
  }
  revalidatePath('/', 'layout');
  return {};
}

export async function replyToReview(reviewId: string, body: string): Promise<{ error?: string }> {
  const input = reviewReplySchema.safeParse({ body });
  if (!input.success) return { error: input.error.issues[0]?.message ?? 'Write a reply.' };
  return run(reviewId, 'reply', { method: 'PUT', body: JSON.stringify(input.data) });
}

export async function removeReviewReply(reviewId: string): Promise<{ error?: string }> {
  return run(reviewId, 'reply', { method: 'DELETE' });
}

export async function reportReview(reviewId: string, reason: ReportReason): Promise<{ error?: string }> {
  const input = reportSchema.safeParse({ reason });
  if (!input.success) return { error: 'Choose a reason.' };
  return run(reviewId, 'report', { method: 'POST', body: JSON.stringify(input.data) });
}
