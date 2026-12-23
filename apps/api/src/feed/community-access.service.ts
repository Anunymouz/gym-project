import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface Viewer {
  userId: string;
  roles: Role[];
}

/** What a person can see and do in the BGYM community. */
export interface Audience {
  userId: string;
  admin: boolean;
  /** Gyms where they have an active membership: they can post from these. */
  memberOf: Set<string>;
  /** Gyms they work at, with their role. Staff see and moderate their gym's community. */
  staffAt: Map<string, 'owner' | 'manager' | 'front_desk'>;
  /** People they blocked or who blocked them: neither sees the other's posts, comments or stories. */
  hidden: Set<string>;
}

/**
 * The rules for the BGYM community, in one place:
 * - everyone signed in sees every gym's and every member's posts and comments, except that a
 *   private member's posts are only for the followers they approved;
 * - a member's stories are for their followers; a gym's stories are for its members and staff;
 * - liking, commenting and following need a gym: an active membership or a staff role, at any gym;
 * - posting needs an active membership at the gym the post is from;
 * - blocking hides both people from each other.
 */
@Injectable()
export class CommunityAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async audience(viewer: Viewer): Promise<Audience> {
    const now = new Date();
    const [memberships, staff, blocks] = await Promise.all([
      this.prisma.membership.findMany({ where: { userId: viewer.userId, status: 'active', endsAt: { gt: now }, gym: { status: 'active' } }, distinct: ['gymId'], select: { gymId: true } }),
      this.prisma.gymStaff.findMany({ where: { userId: viewer.userId }, select: { gymId: true, role: true } }),
      this.prisma.userBlock.findMany({ where: { OR: [{ blockerId: viewer.userId }, { blockedId: viewer.userId }] }, select: { blockerId: true, blockedId: true } }),
    ]);
    return {
      userId: viewer.userId,
      admin: viewer.roles.includes('admin'),
      memberOf: new Set(memberships.map((m) => m.gymId)),
      staffAt: new Map(staff.map((s) => [s.gymId, s.role])),
      hidden: new Set(blocks.map((b) => (b.blockerId === viewer.userId ? b.blockedId : b.blockerId))),
    };
  }

  /** Gyms the person belongs to (member or staff). */
  communityGyms(a: Audience): string[] {
    return [...new Set([...a.memberOf, ...a.staffAt.keys()])];
  }

  /** Can like, comment and follow: belongs to any gym (or is on the BGYM team). Everyone else only looks. */
  canInteract(a: Audience): boolean {
    return a.admin || a.memberOf.size > 0 || a.staffAt.size > 0;
  }

  requireCanInteract(a: Audience): void {
    if (!this.canInteract(a)) throw new ForbiddenException({ message: 'Join a gym to like, comment and follow people.', code: 'gym_required' });
  }

  /** Owners and managers moderate their gym's posts; so does the BGYM team. */
  moderates(a: Audience, gymId: string): boolean {
    const role = a.staffAt.get(gymId);
    return a.admin || role === 'owner' || role === 'manager';
  }

  /** The posts someone may see: gyms', their own, and members' (private accounts only if they follow them; never across a block). */
  postsFor(a: Audience): Prisma.PostWhereInput {
    return {
      OR: [
        { authorKind: 'gym' },
        { authorUserId: a.userId },
        { authorUserId: { notIn: [...a.hidden] }, author: { OR: [{ isPrivate: false }, { followers: { some: { followerId: a.userId } } }] } },
      ],
    };
  }

  /** The Following feed: posts by people they follow, by their gyms, and their own. */
  followingPosts(a: Audience): Prisma.PostWhereInput {
    return {
      OR: [
        { authorKind: 'member', authorUserId: a.userId },
        { authorKind: 'gym', gymId: { in: this.communityGyms(a) } },
        { authorKind: 'member', author: { followers: { some: { followerId: a.userId } } } },
      ],
    };
  }

  /** The live stories someone may see: their own, their gyms', and those of the people they follow. */
  storiesFor(a: Audience): Prisma.StoryWhereInput {
    return {
      status: 'published',
      expiresAt: { gt: new Date() },
      gym: { status: 'active' },
      OR: [
        { authorKind: 'member', authorUserId: a.userId },
        { authorKind: 'gym', gymId: { in: this.communityGyms(a) } },
        { authorKind: 'member', authorUserId: { notIn: [...a.hidden] }, author: { followers: { some: { followerId: a.userId } } } },
      ],
    };
  }

  /** Posting a member post or story: an active membership, and the community rules accepted. */
  async requireCanPost(a: Audience, gymId: string): Promise<void> {
    if (!a.memberOf.has(gymId)) throw new ForbiddenException('You can post in gyms where you have an active membership.');
    await this.requireRules(a.userId);
  }

  async requireRules(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { communityAcceptedAt: true } });
    if (!user?.communityAcceptedAt) throw new ForbiddenException({ message: 'Agree to the community rules first.', code: 'community_rules' });
  }
}
