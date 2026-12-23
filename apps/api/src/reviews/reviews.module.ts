import { Module } from '@nestjs/common';
import { FeedModule } from '../feed/feed.module.js';
import { StoreModule } from '../store/store.module.js';
import { TrainersModule } from '../trainers/trainers.module.js';
import { ReceivedReviewsController, ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Module({
  imports: [FeedModule, TrainersModule, StoreModule],
  controllers: [ReviewsController, ReceivedReviewsController],
  providers: [ReviewsService],
})
export class ReviewsModule {}
