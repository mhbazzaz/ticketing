import { WidgetService } from "./widget.service";
import {
  Body,
  Controller,
  Post,
  Get,
  Param,
  Options,
  Headers,
  Res,
  SetMetadata,
  ForbiddenException,
} from "@nestjs/common";
import type { Response } from "express";
import { Current, User, permit, parse } from "../core";
import { manageInput } from "./widget.dto";
import { WidgetRepository } from "./widget.repository";
const visitor = SetMetadata("provider", true);
@Controller()
export class Widget {
  constructor(
    private repository: WidgetRepository,
    private service: WidgetService,
  ) {}
  private async allow(origin: string, r: Response) {
    const cfg = await this.repository.allow(origin);
    if (!cfg || !origin) throw new ForbiddenException();
    r.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      Vary: "Origin",
    });
    return cfg;
  }
  @visitor @Options("widget/:action") async options(
    @Headers("origin") origin: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.allow(origin, res);
  }
  @visitor @Post("widget/:action") async chat(
    @Param("action") action: string,
    @Headers("origin") origin: string,
    @Res({ passthrough: true }) res: Response,
    @Body() data: unknown,
  ) {
    const cfg = await this.allow(origin, res);
    return this.service.chat(action, origin, data, cfg);
  }
  @Get("chats") async list(@Current() u: User) {
    permit(u, "tickets");
    permit(u, "chat");
    return this.repository.list(u);
  }
  @Post("chats") manage(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    permit(u, "chat");
    const d = parse(manageInput, data);
    return this.repository.manage(u, d);
  }
}
