import { Module } from '@nestjs/common';

import { RbacModule } from '../rbac/rbac.module.js';
import { AccountMailQueue } from './account-mail-queue.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MeController } from './me.controller.js';
import { PasswordResetLimits } from './password-reset-limits.js';
import { VerificationLimits } from './verification-limits.js';

@Module({
  imports: [RbacModule],
  controllers: [AuthController, MeController],
  // Step 30: the reset's limits and the account emails' queue
  providers: [AuthService, VerificationLimits, PasswordResetLimits, AccountMailQueue],
  // Step 31a: the console's "Send the link again" takes the same limits (P10)
  exports: [AuthService, VerificationLimits],
})
export class AuthModule {}
