import { z } from 'zod';

export const MAX_POST_PHOTOS = 4;
export const MAX_POST_LENGTH = 1000;
export const FEED_PAGE_SIZE = 20;

export const postBodySchema = z.string().trim().max(MAX_POST_LENGTH, `Keep it under ${MAX_POST_LENGTH} characters`);

export const MAX_COMMENT_LENGTH = 500;
export const COMMENTS_PAGE_SIZE = 30;
/** Replies shown under a comment before "View more". */
export const REPLIES_SHOWN = 2;
/** Longest video in a post / a story, in seconds. Enforced by the server (and Cloudflare Stream). */
export const MAX_POST_VIDEO_SECONDS = 180;
export const MAX_STORY_VIDEO_SECONDS = 60;
/** Biggest video file the app may upload (Cloudflare Stream's basic upload limit). */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;
export const STORY_HOURS = 24;
export const MAX_STORY_CAPTION = 200;

export interface PostMediaItem {
  type: 'image' | 'video';
  /** Image: the large WebP. Video: the playback URL (MP4 in development, HLS in production). */
  url: string;
  /** Image thumbnail, or the video's poster frame. */
  thumbUrl: string;
  width: number;
  height: number;
  durationSec?: number;
}

export interface PostGym {
  id: string;
  name: string;
  slug: string;
  coverUrl: string | null;
}
/** Who a post or story is from: the gym itself, or a member. */
export type ContentAuthor =
  | { kind: 'gym' }
  | { kind: 'member'; id: string; name: string; avatarUrl: string | null };

export interface FeedPost {
  id: string;
  /** The gym it's from (a gym's own post), or that the member named; null when they named none. */
  gym: PostGym | null;
  author: ContentAuthor;
  body: string | null;
  media: PostMediaItem[];
  likeCount: number;
  likedByMe: boolean;
  commentCount: number;
  /** The viewer wrote it, so they can delete it. */
  mine: boolean;
  /** The viewer follows the member or gym it's from (or belongs to the gym). */
  followingAuthor: boolean;
  createdAt: string;
}

/** A member's post: text plus up to 4 photos or one video (by its upload id). */
export const memberPostSchema = z.object({
  /** One of their gyms, to name it on the post. */
  gymId: z.uuid().optional(),
  body: postBodySchema,
  videoId: z.uuid().optional(),
});
export type MemberPostInput = z.infer<typeof memberPostSchema>;

export interface PostComment {
  id: string;
  body: string;
  author: { id: string; name: string; avatarUrl: string | null };
  /** The viewer can delete it (theirs, on their post, or they run the gym). */
  canDelete: boolean;
  createdAt: string;
  /** The top comment this is a reply under; null for a top comment. */
  parentId: string | null;
  /** In a reply to another reply: the name of the person it answers. */
  replyTo: string | null;
  likeCount: number;
  likedByMe: boolean;
}
export interface LikeResult {
  likeCount: number;
  likedByMe: boolean;
}
/** A top comment with its first replies, oldest first. */
export interface CommentThread extends PostComment {
  replies: PostComment[];
  replyCount: number;
  /** For the replies after these; null when they're all here. */
  repliesCursor: string | null;
}
export interface ReplyPage {
  replies: PostComment[];
  nextCursor: string | null;
}
export interface CommentPage {
  comments: CommentThread[];
  nextCursor: string | null;
}
export const commentSchema = z.object({
  body: z.string().trim().min(1, 'Write a comment').max(MAX_COMMENT_LENGTH, `Keep it under ${MAX_COMMENT_LENGTH} characters`),
  /** The comment (or reply) being answered. */
  replyTo: z.uuid().optional(),
});
export type CommentInput = z.infer<typeof commentSchema>;

// ── Videos ──
export const videoUploadRequestSchema = z.object({ purpose: z.enum(['post', 'story', 'exercise']) });
export type VideoUploadRequest = z.infer<typeof videoUploadRequestSchema>;
export interface VideoUploadTicket {
  id: string;
  /** POST the file here as multipart form data, field "file". One use. */
  uploadUrl: string;
  /** The upload URL is our own API (send the sign-in token) or Cloudflare's (send nothing). */
  authenticated: boolean;
  maxSeconds: number;
  maxBytes: number;
}
export interface VideoUploadStatus {
  id: string;
  status: 'awaiting_upload' | 'processing' | 'ready' | 'failed';
  error: string | null;
  durationSec: number | null;
  posterUrl: string | null;
}

// ── Stories ──
export interface StoryItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  durationSec?: number;
  caption: string | null;
  likedByMe: boolean;
  seen: boolean;
  createdAt: string;
  expiresAt: string;
  /** Only on your own stories. */
  viewCount?: number;
  likeCount?: number;
}
/** One ring in the story tray: everything one gym or member posted in the last 24 hours. */
export interface StoryGroup {
  key: string;
  gym: PostGym | null;
  author: ContentAuthor;
  mine: boolean;
  allSeen: boolean;
  stories: StoryItem[];
}
export interface StoryTray {
  groups: StoryGroup[];
  /** Gyms the viewer can name on a post or story: theirs first, then ones they follow. */
  postableGyms: { id: string; name: string }[];
  communityAccepted: boolean;
}
/** A current story as the gym sees it in its dashboard (with views and likes). */
export interface StaffStory extends StoryItem {
  author: string;
  authorKind: 'gym' | 'member';
}

export const storyBodySchema = z.object({
  gymId: z.uuid().optional(),
  caption: z.string().trim().max(MAX_STORY_CAPTION).optional(),
  videoId: z.uuid().optional(),
});
export type StoryInput = z.infer<typeof storyBodySchema>;

// ── People ──
export const PEOPLE_PAGE_SIZE = 30;
export interface PersonProfile {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** Gyms they've named on a post and still belong to or follow. */
  gyms: { name: string; slug: string }[];
  posts: number;
  followers: number;
  following: number;
  followedByMe: boolean;
  followsMe: boolean;
  /** You asked to follow them and they haven't answered yet. */
  requestedByMe: boolean;
  mine: boolean;
  isPrivate: boolean;
  /** False for a private account you don't follow: its posts, gyms and follower lists are hidden. */
  canSee: boolean;
}
export interface PersonPosts {
  posts: FeedPost[];
  nextCursor: string | null;
}
export interface PersonListItem {
  id: string;
  name: string;
  avatarUrl: string | null;
  followedByMe: boolean;
  /** You asked to follow them and they haven't answered yet (private accounts). */
  requestedByMe: boolean;
  mine: boolean;
}
export interface PeoplePage {
  people: PersonListItem[];
  nextCursor: string | null;
}
export const peopleSearchSchema = z.object({ q: z.string().trim().min(2).max(60) });
/** Someone you might want to follow, and why ("Follows you", "Followed by Ama Owusu"). */
export interface SuggestedPerson extends PersonListItem {
  reason: string;
}
/** Something that happened to you in the community. */
export type ActivityItem = {
  /** Unique in the list. */
  id: string;
  /** Who did it; for likes, the latest. */
  person: PersonListItem;
  at: string;
  /** Since you last opened Activity. */
  isNew: boolean;
} & (
  | { type: 'follow' }
  | { type: 'like'; /** How many more people like the post. */ others: number; post: PostPreview }
  | { type: 'comment'; text: string; post: PostPreview }
  /** Someone answered your comment, on anyone's post. */
  | { type: 'reply'; text: string; post: PostPreview }
  /** Your comment (`text`), on anyone's post, with how many more people like it. */
  | { type: 'comment_like'; others: number; text: string; post: PostPreview }
);
export interface PostPreview {
  id: string;
  text: string | null;
  thumbUrl: string | null;
}
export interface ActivityPage {
  /** People asking to follow you, newest first (first page only, up to 50 at a time). */
  requests: PersonListItem[];
  items: ActivityItem[];
  nextCursor: string | null;
}
export const privacySchema = z.object({ isPrivate: z.boolean() });
export type Privacy = z.infer<typeof privacySchema>;

export interface FollowResult {
  following: boolean;
  /** The account is private: they've been asked. */
  requested: boolean;
  /** How many followers the person has now. */
  followers: number;
}

export interface GymFollowState {
  following: boolean;
  /** A member or on the staff: they get its posts and stories without following. */
  belongs: boolean;
  followers: number;
}

export interface BlockedUser {
  id: string;
  name: string;
  avatarUrl: string | null;
  blockedAt: string;
}

/** Home's two feeds: everyone on BGYM, or people you follow, your gyms and your own posts. */
export const FEEDS = ['everyone', 'following'] as const;
export type FeedChoice = (typeof FEEDS)[number];

export interface FeedPage {
  posts: FeedPost[];
  /** Pass back as ?cursor= for the next (older) page; null at the end. */
  nextCursor: string | null;
}

/** A post as the gym sees it in its dashboard. */
export interface StaffPost extends FeedPost {
  status: 'draft' | 'published' | 'hidden' | 'removed';
  /** Who wrote it: the staff member (gym posts) or the member. */
  authorName: string | null;
  openReports: number;
}

export const REPORT_REASONS = { spam: 'Spam or scam', offensive: 'Offensive or abusive', misleading: 'Misleading or false', other: 'Something else' } as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const reportSchema = z.object({
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(500).optional(),
});
export type ReportInput = z.infer<typeof reportSchema>;

export type ReportTarget = 'post' | 'comment' | 'story' | 'review';

export interface AdminReport {
  id: string;
  targetType: ReportTarget;
  reason: ReportReason;
  details: string | null;
  createdAt: string;
  reporter: string;
  /** What was reported, in a common shape (null when it's already gone). */
  target: { id: string; body: string | null; status: string; /** Where it was posted; for a review, what it's about. Null when no gym was named. */ gymName: string | null; author: string; thumbs: string[]; reportCount: number; /** Reviews only. */ rating?: number; reply?: string | null } | null;
}
