import {
  Body,
  Controller,
  Get,
  Post,
  Module,
  Req,
  Res,
  UnauthorizedException,
  ConflictException,
  Injectable,
  ExecutionContext,
  SetMetadata,
} from "@nestjs/common";
import { APP_GUARD, Reflector } from "@nestjs/core";
import { ThrottlerModule, ThrottlerGuard, Throttle } from "@nestjs/throttler";
import { randomBytes, createHash } from "node:crypto";
import { compare, hash } from "bcryptjs";
import type { Request, Response } from "express";
import { z } from "zod";
import { Database, Current, User, parse, title, staff } from "./core";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const credentials = z.object({
  email: z.email().max(254).toLowerCase(),
  password: z
    .string()
    .min(10)
    .refine((p) => Buffer.byteLength(p) <= 72),
});
const publicRoute = SetMetadata("public", true);
@Injectable()
class SessionGuard {
  constructor(
    private db: Database,
    private reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    if (req.method !== "GET" && req.headers["x-desk"] !== "1")
      throw new UnauthorizedException();
    if (this.reflector.get("public", ctx.getHandler())) return true;
    if (!req.cookies.sid) throw new UnauthorizedException();
    req.user = (
      await this.db.query(
        "select id,name,email,role from users join sessions on users.id=uid where token=$1 and expires>now()",
        [digest(req.cookies.sid)],
      )
    ).rows[0];
    if (!req.user) throw new UnauthorizedException();
    return true;
  }
}
@Controller()
class Accounts {
  constructor(private db: Database) {}
  @Get("me") me(@Current() u: User) {
    return u;
  }
  @publicRoute
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @Post("login")
  async login(
    @Body() data: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { email, password } = parse(credentials, data);
    const user = (
      await this.db.query("select * from users where email=$1", [email])
    ).rows[0];
    if (!user || !(await compare(password, user.password)))
      throw new UnauthorizedException("ایمیل یا رمز عبور نادرست است");
    const sid = randomBytes(32).toString("hex");
    await this.db.query("delete from sessions where expires<=now()");
    await this.db.query("insert into sessions(token,uid) values($1,$2)", [
      digest(sid),
      user.id,
    ]);
    res.cookie("sid", sid, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE !== "false",
      maxAge: 43200000,
      path: "/",
    });
    return { id: user.id };
  }
  @Post("logout") async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.db.query("delete from sessions where token=$1", [
      digest(req.cookies.sid),
    ]);
    res.clearCookie("sid");
  }
  @publicRoute @Post("register") register(@Body() data: unknown) {
    return this.create(data, "customer");
  }
  @Post("agents") agent(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    return this.create(data, "agent");
  }
  private async create(data: unknown, role: string) {
    const { name, email, password } = parse(
      credentials.extend({ name: title }),
      data,
    );
    const result = await this.db.query(
      "insert into users(name,email,password,role) values($1,$2,$3,$4) on conflict do nothing returning id",
      [name, email, await hash(password, 12), role],
    );
    if (!result.rowCount) throw new ConflictException("ایمیل قبلاً ثبت شده است");
    return result.rows[0];
  }
  @Get("people") async people(@Current() u: User) {
    staff(u);
    return (
      await this.db.query("select id,name,email,role from users order by name")
    ).rows;
  }
}
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 360 }])],
  controllers: [Accounts],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
})
export class AccountsModule {}
