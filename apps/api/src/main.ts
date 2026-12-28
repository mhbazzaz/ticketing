import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Module } from "@nestjs/common";
import { json, Request, Response, NextFunction } from "express";
import cookieParser from "cookie-parser";
import { seed } from "./seed";
import { CoreModule, Database } from "./core";
import { AccountsModule } from "./accounts";
import { TicketModule, Tickets } from "./tickets";
import { CatalogModule, RoutingModule, KnowledgeModule } from "./workspace";
@Module({
  imports: [
    CoreModule,
    AccountsModule,
    TicketModule,
    CatalogModule,
    RoutingModule,
    KnowledgeModule,
  ],
})
class AppModule {}
async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(
    cookieParser(),
    json({ limit: "3mb" }),
    (_req: Request, res: Response, next: NextFunction) => {
      res.set("Cache-Control", "no-store");
      next();
    },
  );
  app.enableShutdownHooks();
  const db = app.get(Database);
  await db.migrate();
  await seed(db, app.get(Tickets));
  await app.listen(Number(process.env.PORT || 4000), "127.0.0.1");
}
bootstrap();
