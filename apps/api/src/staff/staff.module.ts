import { Module } from '@nestjs/common';

import { PlatformModule } from '../platform/platform.module.js';
import { PlatformAuditController } from './platform-audit.controller.js';
import { StaffAuthController } from './staff-auth.controller.js';
import { StaffAuthService } from './staff-auth.service.js';
import { StaffLimits } from './staff-limits.js';
import { StaffOriginGuard } from './staff-origin.guard.js';
import { StaffSessions } from './staff-sessions.js';
import { StaffTeamController } from './staff-team.controller.js';
import { StaffTeamService } from './staff-team.service.js';

// Step 23b: the Omnivo team's side of the API: the console's sign-in (/staff-auth), who is signed
// in, the team page and the platform's audit log (/admin). The plans stay in PlansModule; both
// reach the database only through PlatformDb
@Module({
  imports: [PlatformModule],
  controllers: [StaffAuthController, StaffTeamController, PlatformAuditController],
  providers: [StaffAuthService, StaffTeamService, StaffLimits, StaffSessions, StaffOriginGuard],
})
export class StaffModule {}
