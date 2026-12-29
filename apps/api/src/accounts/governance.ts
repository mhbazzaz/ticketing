import {
  Controller,
  Post,
  Get,
  Param,
  Query,
  Body,
  Headers,
  SetMetadata,
  UnauthorizedException,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import { mergeMap, catchError } from "rxjs";
import { Current, User, staff, permit, parse } from "../core";
import { Directory } from "./directory";
import { resources, scopes, eventsInput, issueInput } from "./governance.dto";
import { GovernanceRepository } from "./governance.repository";
import { AccountsRepository } from "./accounts.repository";
@Injectable()
export class Audit implements NestInterceptor {
  constructor(private accounts: AccountsRepository) {}
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest();
    const route = String(req.route.path).replace(/^\//, "");
    const write = (event: string) =>
      this.accounts.audit(req.user?.id ?? null, event, req.ip);
    return next.handle().pipe(
      mergeMap(async (result) => {
        const event =
          route === "logout"
            ? "logout"
            : route === "mfa/confirm"
              ? result?.enabled
                ? "mfa.enable"
                : "mfa.disable"
              : route === "reports/csv"
                ? "ticket.export"
                : route === "agents/:id/access"
                  ? "permission.change"
                  : route === "control/:kind"
                    ? "settings." + req.params.kind
                    : route === "articles" && req.method === "POST"
                      ? "article." + String(req.body.state ?? "published")
                      : route === "knowledge/:id/decision"
                        ? req.body.approve
                          ? "article.published"
                          : "article.rejected"
                        : req.method !== "GET" &&
                            /^(integrations|mailboxes|sso|layout|portal\/settings|organization|engine|closing|services)/.test(
                              route,
                            )
                          ? "settings.change"
                          : null;
        if (event) await write(event);
        return result;
      }),
      catchError(async (err) => {
        if (err instanceof UnauthorizedException && /^(hooks|v1)/.test(route))
          await write("integration.auth_failure");
        throw err;
      }),
    );
  }
}
@Controller()
export class Governance {
  constructor(private repository: GovernanceRepository) {}
  @Get("control") async control(@Current() u: User) {
    staff(u, true);
    return this.repository.control();
  }
  @Get("audit") async events(@Current() u: User, @Query() data: unknown) {
    permit(u, "audit");
    const f = parse(eventsInput, data);
    return this.repository.events(u, f);
  }
  @Get("login-history") async history(@Current() u: User) {
    staff(u);
    return this.repository.history(u);
  }
  @Post("availability") available(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    return this.repository.available(u, data);
  }
  @Post("control/:kind") async save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    if (kind === "sync") return new Directory().sync(this.repository);
    return this.repository.save(kind, data);
  }
  @Get("issues/:ticket") async issues(
    @Current() u: User,
    @Param("ticket") ticket: string,
  ) {
    permit(u, "tickets");
    return this.repository.issues(u, ticket);
  }
  @Post("issues") async issue(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const r = parse(issueInput, data);
    return this.repository.issue(u, r);
  }
  @SetMetadata("provider", true) @Get("openapi.json") spec() {
    return {
      openapi: "3.0.3",
      info: { title: "Rasa Desk", version: "1" },
      servers: [{ url: "/api" }],
      components: {
        securitySchemes: { token: { type: "http", scheme: "bearer" } },
      },
      security: [{ token: [] }],
      paths: Object.fromEntries(
        resources.map((r) => [
          "/v1/" + r,
          {
            get: {
              summary: "Read " + r,
              parameters: [
                { name: "after", in: "query", schema: { type: "integer" } },
              ],
              responses: {
                "200": { description: "Up to 100 rows" },
                "401": { description: "Unauthorized" },
                "403": { description: "Missing scope" },
              },
            },
          },
        ]),
      ),
    };
  }
  @SetMetadata("provider", true)
  @Throttle({ default: { limit: 100, ttl: 60000 } })
  @Get("v1/:resource")
  async read(
    @Param("resource") resource: string,
    @Headers("authorization") auth: string,
    @Query("after") after?: string,
  ) {
    const r = parse(scopes, resource);
    if (!/^Bearer [a-f0-9]{64}$/.test(auth ?? ""))
      throw new UnauthorizedException();
    return this.repository.read(auth, after, r);
  }
}
