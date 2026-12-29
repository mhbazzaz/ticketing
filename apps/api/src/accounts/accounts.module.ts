import { GovernanceRepository } from "./governance.repository";
import { Sso, SsoProvider } from "./sso";
import { Governance, Audit } from "./governance";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { SessionGuard } from "./session.guard";
import { AccountsRepository } from "./accounts.repository";
import { AccountsController } from "./accounts.controller";
import { AccountsService } from "./accounts.service";
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 600 }])],
  controllers: [Sso, Governance, AccountsController],
  providers: [
    GovernanceRepository,
    SsoProvider,
    { provide: APP_INTERCEPTOR, useClass: Audit },
    AccountsService,
    AccountsRepository,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AccountsModule {}
