import { Controller, Delete, Get, Param, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import type { FollowResult, PeoplePage, PersonPosts, PersonProfile } from '@bgym/shared';
import { CurrentUser } from '../auth/decorators.js';
import type { AccessClaims } from '../auth/token.service.js';
import { PeopleService } from './people.service.js';

const id = z.uuid();
const cursorQuery = z.object({ cursor: z.string().max(200).optional() });

/** Profiles, followers and following. */
@Controller()
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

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
