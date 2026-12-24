import { Controller, Get, Query } from '@nestjs/common';
import { adminPeopleQuerySchema, type AdminOverview, type AdminPeople, type AdminPeopleQuery } from '@bgym/shared';
import { Roles } from '../auth/decorators.js';
import { AdminPlatformService } from './admin-platform.service.js';

/** BGYM team only. */
@Controller('admin')
@Roles('admin')
export class AdminPlatformController {
  constructor(private readonly platform: AdminPlatformService) {}

  @Get('overview')
  overview(): Promise<AdminOverview> {
    return this.platform.overview();
  }

  @Get('members')
  members(@Query({ schema: adminPeopleQuerySchema }) query: AdminPeopleQuery): Promise<AdminPeople> {
    return this.platform.people(query);
  }
}
