import { Module } from '@nestjs/common';
import { FeedModule } from '../feed/feed.module.js';
import { ChallengesController } from './challenges.controller.js';
import { ChallengesService } from './challenges.service.js';
import { StaffChallengesService } from './staff-challenges.service.js';

@Module({
  imports: [FeedModule],
  controllers: [ChallengesController],
  providers: [ChallengesService, StaffChallengesService],
})
export class ChallengesModule {}
