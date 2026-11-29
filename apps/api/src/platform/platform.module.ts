import { Module } from '@nestjs/common';

import { PlatformDb } from './platform-db.js';
import { StaffGuard } from './staff.guard.js';

// Step 23a: what every Admin console route shares: the database's role switch (PlatformDb) and
// the staff guard. AppModule imports it to register StaffGuard as a global guard; PlansModule (and
// step 24's modules) for PlatformDb
@Module({
  providers: [PlatformDb, StaffGuard],
  exports: [PlatformDb, StaffGuard],
})
export class PlatformModule {}
