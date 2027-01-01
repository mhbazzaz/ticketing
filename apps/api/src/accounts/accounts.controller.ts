import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  ParseIntPipe,
  Req,
  Query,
  Res,
  SetMetadata,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { Throttle } from "@nestjs/throttler";
import { Current, User } from "../core";
import { AccountsService } from "./accounts.service";
const publicRoute = SetMetadata("public", true);
const limit = Throttle({ default: { limit: 12, ttl: 60000 } });
@Controller()
export class AccountsController {
  constructor(private service: AccountsService) {}
  @publicRoute @Get("health") health() {
    return this.service.health();
  }
  @Get("me") me(@Current() u: User) {
    return u;
  }
  @publicRoute @limit @Post("login") async login(
    @Req() req: Request,
    @Body() data: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { id, sid } = await this.service.login(data, req.ip || "");
    res.cookie("sid", sid, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.COOKIE_SECURE !== "false",
      maxAge: 43200000,
      path: "/",
    });
    return { id };
  }
  @Post("logout") logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.clearCookie("sid");
    return this.service.logout(req.cookies.sid);
  }
  @publicRoute @limit @Post("register") register(@Body() data: unknown) {
    return this.service.register(data);
  }
  @Post("agents") agent(@Current() u: User, @Body() data: unknown) {
    return this.service.register(data, u);
  }
  @Get("people") people(
    @Current() u: User,
    @Query() query: Record<string, string | undefined>,
  ) {
    if (query.page) return this.service.directory(u, query);
    return this.service.people(u, query.scope === "staff");
  }
  @Post("agents/:id/access") access(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
    @Body() data: unknown,
  ) {
    return this.service.access(u, id, data);
  }
  @limit @Post("mfa/start") start(@Current() u: User, @Body() data: unknown) {
    return this.service.enroll(u, data);
  }
  @limit @Post("mfa/confirm") confirm(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    return this.service.configure(u, data);
  }
  @publicRoute @limit @Post("forgot") forgot(@Body() data: unknown) {
    return this.service.forgot(data);
  }
  @publicRoute @limit @Post("reset") reset(@Body() data: unknown) {
    return this.service.reset(data);
  }
}
