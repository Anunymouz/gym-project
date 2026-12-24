import { Injectable, NotFoundException } from '@nestjs/common';
import type { GymFollowState } from '@bgym/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { CommunityAccessService, type Viewer } from './community-access.service.js';

/** Following a gym: its posts come into the Following feed and its stories into the tray, with or without a membership. */
@Injectable()
export class GymFollowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
  ) {}

  async state(viewer: Viewer, slug: string): Promise<GymFollowState> {
    return this.answer(viewer, await this.liveGymId(slug));
  }

  async set(viewer: Viewer, slug: string, on: boolean): Promise<GymFollowState> {
    const pair = { gymId: await this.liveGymId(slug), userId: viewer.userId };
    if (on) await this.prisma.gymFollow.createMany({ data: [pair], skipDuplicates: true });
    else await this.prisma.gymFollow.deleteMany({ where: pair });
    return this.answer(viewer, pair.gymId);
  }

  private async answer(viewer: Viewer, gymId: string): Promise<GymFollowState> {
    const [a, followers] = await Promise.all([this.access.audience(viewer), this.prisma.gymFollow.count({ where: { gymId, user: { status: 'active' } } })]);
    return { following: a.follows.has(gymId), belongs: a.memberOf.has(gymId) || a.staffAt.has(gymId), followers };
  }

  private async liveGymId(slug: string): Promise<string> {
    const gym = await this.prisma.gym.findFirst({ where: { slug, status: 'active' }, select: { id: true } });
    if (!gym) throw new NotFoundException('Gym not found');
    return gym.id;
  }
}
