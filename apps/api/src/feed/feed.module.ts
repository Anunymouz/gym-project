import { Module } from '@nestjs/common';
import { ActivityService } from './activity.service.js';
import { AdminReportsController } from './admin-reports.controller.js';
import { CommentsService } from './comments.service.js';
import { CommunityAccessService } from './community-access.service.js';
import { CommunityController } from './community.controller.js';
import { FeedController } from './feed.controller.js';
import { FindPeopleService } from './find-people.service.js';
import { GymFollowsService } from './gym-follows.service.js';
import { PeopleController } from './people.controller.js';
import { PeopleService } from './people.service.js';
import { PostAlertsService } from './post-alerts.service.js';
import { PostsService } from './posts.service.js';
import { StoriesService } from './stories.service.js';

@Module({
  controllers: [FeedController, CommunityController, PeopleController, AdminReportsController],
  providers: [PostsService, CommentsService, StoriesService, PeopleService, FindPeopleService, ActivityService, GymFollowsService, PostAlertsService, CommunityAccessService],
  exports: [CommunityAccessService],
})
export class FeedModule {}
