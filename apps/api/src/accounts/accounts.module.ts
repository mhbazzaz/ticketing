import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { SessionGuard } from "./session.guard";
import { AccountsRepository } from "./accounts.repository";
import { AccountsController } from "./accounts.controller";
import { AccountsService } from "./accounts.service";
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 600 }])],
  controllers: [AccountsController],
  providers: [
    AccountsService,
    AccountsRepository,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AccountsModule {}
