import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { peopleSearchSchema, privacySchema, type ActivityPage, type FollowResult, type PeoplePage, type PersonListItem, type PersonPosts, type PersonProfile, type Privacy, type SuggestedPerson } from '@bgym/shared';
import { CurrentUser } from '../auth/decorators.js';
import type { AccessClaims } from '../auth/token.service.js';
import { ActivityService } from './activity.service.js';
import { FindPeopleService } from './find-people.service.js';
import { PeopleService } from './people.service.js';

const id = z.uuid();
const cursorQuery = z.object({ cursor: z.string().max(200).optional() });

/** Profiles, followers, following, and activity (who followed you, likes and comments). */
@Controller()
export class PeopleController {
  constructor(
    private readonly people: PeopleService,
    private readonly happened: ActivityService,
    private readonly find: FindPeopleService,
  ) {}

  @Get('people')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  search(@CurrentUser() user: AccessClaims, @Query({ schema: peopleSearchSchema }) { q }: { q: string }): Promise<PersonListItem[]> {
    return this.find.search(user, q);
  }

  @Get('me/suggestions')
  suggestions(@CurrentUser() user: AccessClaims): Promise<SuggestedPerson[]> {
    return this.find.suggestions(user);
  }

  @Get('people/:userId')
  profile(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<PersonProfile> {
    return this.people.profile(user, userId);
  }

  @Get('people/:userId/posts')
  posts(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string, @Query({ schema: cursorQuery }) query: { cursor?: string }): Promise<PersonPosts> {
    return this.people.postsOf(user, userId, query.cursor);
  }

  @Get('people/:userId/followers')
  followers(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string, @Query({ schema: cursorQuery }) query: { cursor?: string }): Promise<PeoplePage> {
    return this.people.list(user, userId, 'followers', query.cursor);
  }

  @Get('people/:userId/following')
  following(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string, @Query({ schema: cursorQuery }) query: { cursor?: string }): Promise<PeoplePage> {
    return this.people.list(user, userId, 'following', query.cursor);
  }

  @Get('me/activity')
  activity(@CurrentUser() user: AccessClaims, @Query({ schema: cursorQuery }) query: { cursor?: string }): Promise<ActivityPage> {
    return this.happened.page(user.userId, query.cursor);
  }

  @Get('me/activity/unread')
  async unread(@CurrentUser() user: AccessClaims): Promise<{ count: number }> {
    return { count: await this.happened.unread(user.userId) };
  }

  /** Called when Activity is opened. */
  @Post('me/activity/seen')
  @HttpCode(HttpStatus.NO_CONTENT)
  async seen(@CurrentUser() user: AccessClaims): Promise<void> {
    await this.happened.markSeen(user.userId);
  }

  @Put('me/privacy')
  @Throttle({ default: { limit: 30, ttl: 60 * 60_000 } })
  privacy(@CurrentUser() user: AccessClaims, @Body({ schema: privacySchema }) body: Privacy): Promise<Privacy> {
    return this.people.setPrivacy(user.userId, body);
  }

  @Put('me/follow-requests/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async accept(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<void> {
    await this.people.answer(user.userId, userId, true);
  }

  @Delete('me/follow-requests/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async decline(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<void> {
    await this.people.answer(user.userId, userId, false);
  }

  @Delete('me/followers/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeFollower(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<void> {
    await this.people.removeFollower(user.userId, userId);
  }

  @Put('me/following/:userId')
  @Throttle({ default: { limit: 120, ttl: 60 * 60_000 } })
  follow(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<FollowResult> {
    return this.people.follow(user, userId);
  }

  @Delete('me/following/:userId')
  unfollow(@CurrentUser() user: AccessClaims, @Param('userId', { schema: id }) userId: string): Promise<FollowResult> {
    return this.people.unfollow(user.userId, userId);
  }
}
