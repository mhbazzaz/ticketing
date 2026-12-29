import { QueryErrorFilter } from "./database/query-error.filter";
import { PortalRepository } from "./portal.repository";
import { OrganizationRepository } from "./organization.repository";
import { CustomRepository } from "./custom.repository";
import { Custom } from "./custom";
import { Portal } from "./portal";
import { OrganizationController } from "./organization";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { urlencoded, json, Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import { seed } from "./seed";
import { CoreModule, Database } from "./core";
import { AccountsModule } from "./accounts/accounts.module";
import { TicketsModule } from "./tickets/tickets.module";
import { WorkspaceModule } from "./workspace/workspace.module";
import { ChannelsModule } from "./channels/channels.module";
import { SurveysModule } from "./surveys/surveys.module";
import { ReportsModule } from "./reports/reports.module";
import { AutomationModule } from "./automation/automation.module";
import { Tickets } from "./tickets/tickets.service";
@Module({
  providers: [PortalRepository, OrganizationRepository, CustomRepository],
  controllers: [Custom, OrganizationController, Portal],
  imports: [
    CoreModule,
    AccountsModule,
    TicketsModule,
    WorkspaceModule,
    ChannelsModule,
    SurveysModule,
    ReportsModule,
    AutomationModule,
  ],
})
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  if (process.env.TRUST_PROXY_HOPS)
    app
      .getHttpAdapter()
      .getInstance()
      .set("trust proxy", Number(process.env.TRUST_PROXY_HOPS));
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.use(
    cookieParser(),
    urlencoded({ extended: false, limit: "100kb" }),
    json({ limit: "3mb" }),
    (_req: Request, res: Response, next: NextFunction) => {
      res.set({
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
      });
      next();
    },
  );
  app.useGlobalFilters(new QueryErrorFilter());
  app.enableShutdownHooks();
  const db = app.get(Database);
  if (process.env.MIGRATED_EXTERNALLY !== "true") await db.migrate();
  await seed(db, app.get(Tickets));
  await app.listen(
    Number(process.env.PORT || 4000),
    process.env.BIND_ADDRESS || "127.0.0.1",
  );
}
bootstrap();
