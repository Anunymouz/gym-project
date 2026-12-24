import { Module } from '@nestjs/common';
import { AdminFeesController } from './admin-fees.controller.js';
import { AdminGymsController } from './admin-gyms.controller.js';
import { AdminPaymentsService } from './admin-payments.service.js';
import { AdminGymsService } from './admin-gyms.service.js';
import { AdminPlatformController } from './admin-platform.controller.js';
import { AdminPlatformService } from './admin-platform.service.js';

@Module({ controllers: [AdminGymsController, AdminFeesController, AdminPlatformController], providers: [AdminGymsService, AdminPaymentsService, AdminPlatformService] })
export class AdminModule {}
