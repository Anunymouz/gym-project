import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  createPlanSchema,
  membersQuerySchema,
  updatePlanSchema,
  type CreatePlanInput,
  type GymMember,
  type GymOverview,
  type GymFee,
  type GymProfile,
  type MembersQuery,
  updateGymProfileSchema,
  type RemindResponse,
  type RevenueMonth,
  revenueQuerySchema,
  type StaffGym,
  type StaffPlan,
  type UpdatePlanInput,
} from '@bgym/shared';
import { CurrentUser } from '../auth/decorators.js';
import type { AccessClaims } from '../auth/token.service.js';
import { FeesService } from '../fees/fees.service.js';
import { RemindersService } from '../reminders/reminders.service.js';
import { StaffAccessService } from './staff-access.service.js';
import { StaffService } from './staff.service.js';

const id = z.uuid();

/** Gym dashboard API. Every route checks the caller is staff at that gym. */
@Controller('staff')
export class StaffController {
  constructor(
    private readonly staff: StaffService,
    private readonly access: StaffAccessService,
    private readonly reminders: RemindersService,
    private readonly fees: FeesService,
  ) {}

  @Get('gyms')
  gyms(@CurrentUser() user: AccessClaims): Promise<StaffGym[]> {
    return this.staff.gymsFor(user.userId);
  }

  @Get('gyms/:gymId/overview')
  async overview(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string): Promise<GymOverview> {
    const role = await this.access.require(user, gymId);
    return this.staff.overview(gymId, role !== 'front_desk');
  }

  @Get('gyms/:gymId/members')
  async members(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Query({ schema: membersQuerySchema }) query: MembersQuery): Promise<GymMember[]> {
    await this.access.require(user, gymId);
    return this.staff.members(gymId, query);
  }

  /** Emails the member a renewal reminder now. Any staff role; once per membership per 24 hours. */
  @Post('gyms/:gymId/memberships/:membershipId/remind')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async remind(
    @CurrentUser() user: AccessClaims,
    @Param('gymId', { schema: id }) gymId: string,
    @Param('membershipId', { schema: id }) membershipId: string,
  ): Promise<RemindResponse> {
    await this.access.require(user, gymId);
    return this.reminders.remindNow(gymId, membershipId, user.userId);
  }

  /** BGYM's fee on this gym's membership sales (shown in the gym portal). */
  @Get('gyms/:gymId/fee')
  async fee(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string): Promise<GymFee> {
    await this.access.require(user, gymId);
    return this.fees.forGym(gymId);
  }

  @Get('gyms/:gymId/profile')
  async profile(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string): Promise<GymProfile> {
    await this.access.require(user, gymId);
    return this.staff.profile(gymId);
  }

  @Patch('gyms/:gymId/profile')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async updateProfile(
    @CurrentUser() user: AccessClaims,
    @Param('gymId', { schema: id }) gymId: string,
    @Body({ schema: updateGymProfileSchema }) body: z.output<typeof updateGymProfileSchema>,
  ): Promise<GymProfile> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.updateProfile(gymId, user.userId, body);
  }

  /** Money is for owners and managers only. */
  @Get('gyms/:gymId/revenue')
  async revenue(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Query({ schema: revenueQuerySchema }) query: { month?: string }): Promise<RevenueMonth> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.revenue(gymId, query.month);
  }

  @Get('gyms/:gymId/plans')
  async plans(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string): Promise<StaffPlan[]> {
    await this.access.require(user, gymId);
    return this.staff.plans(gymId);
  }

  @Post('gyms/:gymId/plans')
  async createPlan(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Body({ schema: createPlanSchema }) body: CreatePlanInput): Promise<StaffPlan> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.createPlan(gymId, user.userId, body);
  }

  @Patch('gyms/:gymId/plans/:planId')
  async updatePlan(
    @CurrentUser() user: AccessClaims,
    @Param('gymId', { schema: id }) gymId: string,
    @Param('planId', { schema: id }) planId: string,
    @Body({ schema: updatePlanSchema }) body: UpdatePlanInput,
  ): Promise<StaffPlan> {
    await this.access.require(user, gymId, ['owner', 'manager']);
    return this.staff.updatePlan(gymId, planId, user.userId, body);
  }
}
