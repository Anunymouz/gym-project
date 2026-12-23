import { Injectable } from '@nestjs/common';
import { ANDROID_CHANNELS } from '@bgym/shared';
import { NotificationSettingsService } from '../notifications/notification-settings.service.js';
import { PushService } from '../notifications/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** A post's likes alert the phone at most this often, however many come in. */
const LIKES_EVERY = 60 * 60_000;
const MAX_QUOTE = 120;

/** Likes and comments on a member's own post, on their phone if they want it. Never delays or fails the like or comment. */
@Injectable()
export class PostAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: NotificationSettingsService,
    private readonly push: PushService,
  ) {}

  liked(post: { id: string; authorKind: string; authorUserId: string }, byId: string): void {
    if (post.authorKind !== 'member' || post.authorUserId === byId) return;
    void (async () => {
      if (!(await this.settings.allowing([post.authorUserId], 'likes', 'push')).has(post.authorUserId)) return;
      // Claim the hour first, so likes at the same moment (or two servers) send one alert.
      const { count } = await this.prisma.post.updateMany({ where: { id: post.id, OR: [{ likesAlertedAt: null }, { likesAlertedAt: { lt: new Date(Date.now() - LIKES_EVERY) } }] }, data: { likesAlertedAt: new Date() } });
      if (!count) return;
      const [name, others] = await Promise.all([this.nameOf(byId), this.prisma.postLike.count({ where: { postId: post.id, userId: { notIn: [byId, post.authorUserId] } } })]);
      const who = others === 0 ? name : `${name} and ${others} ${others === 1 ? 'other' : 'others'}`;
      await this.send(post, 'New like', `${who} liked your post.`);
    })().catch(() => undefined);
  }

  commented(post: { id: string; authorKind: string; authorUserId: string }, byId: string, text: string): void {
    if (post.authorKind !== 'member' || post.authorUserId === byId) return;
    void (async () => {
      if (!(await this.settings.allowing([post.authorUserId], 'comments', 'push')).has(post.authorUserId)) return;
      const letters = Array.from(new Intl.Segmenter().segment(text), (s) => s.segment); // whole emojis
      const quote = letters.length > MAX_QUOTE ? `${letters.slice(0, MAX_QUOTE).join('').trimEnd()}…` : text;
      await this.send(post, 'New comment', `${await this.nameOf(byId)} commented: “${quote}”`);
    })().catch(() => undefined);
  }

  private async nameOf(userId: string): Promise<string> {
    return (await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } })).name ?? 'BGYM member';
  }

  private send(post: { id: string; authorUserId: string }, title: string, body: string): Promise<number> {
    return this.push.send([post.authorUserId], { title, body, channelId: ANDROID_CHANNELS.community, data: { url: `/post/${post.id}` } });
  }
}
