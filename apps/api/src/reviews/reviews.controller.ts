import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { reportSchema, reviewReplySchema, reviewSchema, reviewTargetTypeSchema, type ReportInput, type ReviewInput, type ReviewReplyInput, type ReviewTargetType } from '@bgym/shared';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { AccessClaims } from '../auth/token.service.js';
import { StaffAccessService } from '../staff/staff-access.service.js';
import { SellersService } from '../store/sellers.service.js';
import { TrainersService } from '../trainers/trainers.service.js';
import { ReviewsService } from './reviews.service.js';

const id = z.uuid();
const pageQuery = z.object({ cursor: z.string().max(200).optional() });
type PageQuery = z.infer<typeof pageQuery>;

/** Members: read reviews, and write, edit or delete their own. */
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  /** GET /v1/reviews/gym/<gymId> */
  @Get('reviews/:type/:targetId')
  list(@CurrentUser() user: AccessClaims, @Param('type', { schema: reviewTargetTypeSchema }) type: ReviewTargetType, @Param('targetId', { schema: id }) targetId: string, @Query({ schema: pageQuery }) q: PageQuery) {
    return this.reviews.list(user, type, targetId, q.cursor);
  }

  @Get('me/reviews/:type/:targetId')
  mine(@CurrentUser() user: AccessClaims, @Param('type', { schema: reviewTargetTypeSchema }) type: ReviewTargetType, @Param('targetId', { schema: id }) targetId: string) {
    return this.reviews.mine(user.userId, type, targetId);
  }

  @Put('me/reviews/:type/:targetId')
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  save(@CurrentUser() user: AccessClaims, @Param('type', { schema: reviewTargetTypeSchema }) type: ReviewTargetType, @Param('targetId', { schema: id }) targetId: string, @Body({ schema: reviewSchema }) body: ReviewInput) {
    return this.reviews.save(user.userId, type, targetId, body);
  }

  @Delete('me/reviews/:type/:targetId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AccessClaims, @Param('type', { schema: reviewTargetTypeSchema }) type: ReviewTargetType, @Param('targetId', { schema: id }) targetId: string): Promise<void> {
    await this.reviews.remove(user.userId, type, targetId);
  }

  @Post('reviews/:reviewId/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Throttle({ default: { limit: 20, ttl: 60 * 60_000 } })
  async report(@CurrentUser() user: AccessClaims, @Param('reviewId', { schema: id }) reviewId: string, @Body({ schema: reportSchema }) body: ReportInput): Promise<void> {
    await this.reviews.report(user, reviewId, body);
  }

  /** The gym, trainer or seller answers (one public reply, which they can change). */
  @Put('reviews/:reviewId/reply')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60 * 60_000 } })
  async reply(@CurrentUser() user: AccessClaims, @Param('reviewId', { schema: id }) reviewId: string, @Body({ schema: reviewReplySchema }) body: ReviewReplyInput): Promise<void> {
    await this.reviews.reply(user, reviewId, body.body);
  }

  @Delete('reviews/:reviewId/reply')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeReply(@CurrentUser() user: AccessClaims, @Param('reviewId', { schema: id }) reviewId: string): Promise<void> {
    await this.reviews.reply(user, reviewId, null);
  }
}

/** Dashboards: the reviews a gym, trainer or seller has received. */
@Controller()
export class ReceivedReviewsController {
  constructor(
    private readonly reviews: ReviewsService,
    private readonly staff: StaffAccessService,
    private readonly trainers: TrainersService,
    private readonly sellers: SellersService,
  ) {}

  @Get('staff/gyms/:gymId/reviews')
  async gym(@CurrentUser() user: AccessClaims, @Param('gymId', { schema: id }) gymId: string, @Query({ schema: pageQuery }) q: PageQuery) {
    await this.staff.require(user, gymId);
    return this.reviews.received(user.userId, { gymId }, q.cursor);
  }

  @Get('trainer/reviews')
  @Roles('trainer')
  async trainer(@CurrentUser() user: AccessClaims, @Query({ schema: pageQuery }) q: PageQuery) {
    return this.reviews.received(user.userId, { trainerId: (await this.trainers.requireTrainer(user.userId)).id }, q.cursor);
  }

  @Get('partner/reviews')
  @Roles('partner')
  async partner(@CurrentUser() user: AccessClaims, @Query({ schema: pageQuery }) q: PageQuery) {
    return this.reviews.received(user.userId, { product: { sellerId: await this.sellers.partnerSellerId(user.userId) } }, q.cursor);
  }

  @Get('admin/store/own/reviews')
  @Roles('admin')
  async own(@CurrentUser() user: AccessClaims, @Query({ schema: pageQuery }) q: PageQuery) {
    return this.reviews.received(user.userId, { product: { sellerId: await this.sellers.platformSellerId() } }, q.cursor);
  }

  /** Removing a whole review is with the other reports (admin/reviews/:id/remove). */
  @Post('admin/reviews/:reviewId/remove-reply')
  @Roles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeReply(@CurrentUser() user: AccessClaims, @Param('reviewId', { schema: id }) reviewId: string): Promise<void> {
    await this.reviews.removeReply(user.userId, reviewId);
  }
}
