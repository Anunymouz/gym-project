import { z } from 'zod';

export const REVIEW_TARGETS = ['gym', 'trainer', 'product'] as const;
export type ReviewTargetType = (typeof REVIEW_TARGETS)[number];
export const reviewTargetTypeSchema = z.enum(REVIEW_TARGETS);

export const MAX_REVIEW_LENGTH = 1000;
export const MAX_REVIEW_REPLY_LENGTH = 1000;
export const REVIEWS_PAGE_SIZE = 20;

/** What each number of stars means, shown while someone picks. */
export const STAR_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = { 1: 'Poor', 2: 'Could be better', 3: 'Okay', 4: 'Good', 5: 'Excellent' };

export const reviewSchema = z.object({
  rating: z.number().int().min(1, 'Choose from 1 to 5 stars').max(5, 'Choose from 1 to 5 stars'),
  /** Optional: stars alone are fine. */
  body: z.string().trim().max(MAX_REVIEW_LENGTH, `Keep it under ${MAX_REVIEW_LENGTH} characters`).optional(),
});
export type ReviewInput = z.infer<typeof reviewSchema>;

export const reviewReplySchema = z.object({
  body: z.string().trim().min(2, 'Write a reply').max(MAX_REVIEW_REPLY_LENGTH, `Keep it under ${MAX_REVIEW_REPLY_LENGTH} characters`),
});
export type ReviewReplyInput = z.infer<typeof reviewReplySchema>;

/** Average stars (one decimal) and how many reviews. Null everywhere until the first review. */
export interface Rating {
  average: number;
  count: number;
}

export function toRating(count: number, sum: number): Rating | null {
  return count > 0 ? { average: Math.round((sum / count) * 10) / 10, count } : null;
}

/** Reviews are public, so only a first name and last initial are shown: "Ama O." */
export function reviewerName(firstName: string | null, lastName: string | null, name: string | null): string {
  const [first, ...rest] = (name ?? '').trim().split(/\s+/);
  const given = firstName?.trim() || first;
  const family = firstName?.trim() ? lastName?.trim() : rest.at(-1);
  if (!given) return 'BGYM member';
  return family ? `${given} ${[...family][0]!.toUpperCase()}.` : given;
}

export interface Review {
  id: string;
  rating: number;
  body: string | null;
  author: { id: string; name: string; avatarUrl: string | null };
  mine: boolean;
  createdAt: string;
  edited: boolean;
  /** From the gym, the trainer or the seller. */
  reply: { body: string; at: string } | null;
}

export interface ReviewSummary {
  rating: Rating | null;
  /** How many reviews gave 1, 2, 3, 4 and 5 stars, in that order. */
  breakdown: [number, number, number, number, number];
}

export interface ReviewPage {
  summary: ReviewSummary;
  reviews: Review[];
  nextCursor: string | null;
}

/** The viewer's own side of it: their review, and whether they may write one. */
export interface MyReview {
  target: { type: ReviewTargetType; id: string; name: string; imageUrl: string | null };
  canReview: boolean;
  /** Why not, in plain words. */
  reason: string | null;
  review: { rating: number; body: string | null } | null;
}

/** A review as the gym, trainer or seller sees it in their dashboard. */
export interface ReceivedReview extends Review {
  /** The product's name, for sellers. */
  subject: string | null;
}
export interface ReceivedReviews {
  summary: ReviewSummary;
  /** Reviews without a reply yet. */
  unanswered: number;
  reviews: ReceivedReview[];
  nextCursor: string | null;
}
