import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { challengeSchema, type ChallengeDetail, type ChallengeInput, type ChallengeList, type StaffChallenge, type StaffChallengePerson, type TrainedToday } from '@bgym/shared';
import { CurrentUser } from '../auth/decorators.js';
import type { AccessClaims } from '../auth/token.service.js';
import { StaffAccessService } from '../staff/staff-access.service.js';
import { ChallengesService } from './challenges.service.js';
import { StaffChallengesService } from './staff-challenges.service.js';

const id = z.uuid();
const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80);

@Controller()
export class ChallengesController {
  constructor(
    private readonly challenges: ChallengesService,
    private readonly staff: StaffChallengesService,
    private readonly access: StaffAccessService,
  ) {}

  @Get('challenges')
  home(@CurrentUser() user: AccessClaims): Promise<ChallengeList> {
    return this.challenges.home(user);
  }

  @Get('gyms/:slug/challenges')
  ofGym(@CurrentUser() user: AccessClaims, @Param('slug', { schema: slug }) gym: string): Promise<ChallengeList> {
    return this.challenges.ofGym(user, gym);
  }

  @Get('challenges/:id')
  one(@CurrentUser() user: AccessClaims, @Param('id', { schema: id }) challengeId: string): Promise<ChallengeDetail> {
    return this.challenges.one(user, challengeId);
  }

  @Put('challenges/:id/join')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  join(@CurrentUser() user: AccessClaims, @Param('id', { schema: id }) challengeId: string): Promise<ChallengeDetail> {
    return this.challenges.join(user, challengeId);
  }

  @Delete('challenges/:id/join')
  leave(@CurrentUser() user: AccessClaims, @Param('id', { schema: id }) challengeId: string): Promise<ChallengeDetail> {
    return this.challenges.leave(user, challengeId);
  }

  @Put('me/trained-today')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  logToday(@CurrentUser() user: AccessClaims): Promise<TrainedToday> {
    return this.challenges.logToday(user.userId, true);
  }

  @Delete('me/trained-today')
  undoToday(@CurrentUser() user: AccessClaims): Promise<TrainedToday> {
    return this.challenges.logToday(user.userId, false);
  }

  // ── Gym staff ──
  @Get('staff/gyms/:gymId/challenges')
  async staffList(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string): Promise<StaffChallenge[]> {
    await this.access.require(user, gymId);
    return this.staff.list(gymId);
  }

  @Post('staff/gyms/:gymId/challenges')
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  async create(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Body({ schema: challengeSchema }) body: ChallengeInput): Promise<StaffChallenge> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.create(gymId, user.userId, body);
  }

  @Patch('staff/gyms/:gymId/challenges/:id')
  async update(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Param('id', { schema: id }) challengeId: string, @Body({ schema: challengeSchema }) body: ChallengeInput): Promise<StaffChallenge> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.update(gymId, challengeId, user.userId, body);
  }

  @Delete('staff/gyms/:gymId/challenges/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Param('id', { schema: id }) challengeId: string): Promise<void> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    await this.staff.cancel(gymId, challengeId, user.userId);
  }

  @Get('staff/gyms/:gymId/challenges/:id/people')
  async people(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Param('id', { schema: id }) challengeId: string): Promise<StaffChallengePerson[]> {
    await this.access.require(user, gymId);
    return this.staff.people(gymId, challengeId);
  }

  @Delete('staff/gyms/:gymId/challenges/:id/people/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Param('id', { schema: id }) challengeId: string, @Param('userId', { schema: id }) userId: string): Promise<void> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    await this.staff.remove(gymId, challengeId, userId, user.userId);
  }
}
