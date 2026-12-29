import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import { User, Current, permit, staff, parse } from "../core";
import type {
  Macro,
  ViewLibrary,
  Collaboration,
  NotificationFeed,
} from "@desk/contracts";
import {
  view,
  task,
  followInput,
  savePreferencesInput,
  policyInput,
} from "./tools.dto";
import { TicketToolsRepository } from "./tools.repository";

@Controller()
export class TicketTools {
  constructor(private repository: TicketToolsRepository) {}
  @Get("viewing/:id") async viewers(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.viewers(u, key);
  }
  @Post("viewing/:id") async viewTicket(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.viewTicket(u, key);
  }
  @Get("macros") async macros(@Current() u: User): Promise<Macro[]> {
    if (!u.permissions?.includes("macros")) permit(u, "tickets");
    else staff(u);
    return this.repository.macros(u);
  }
  @Post("macros") saveMacro(@Current() u: User, @Body() data: unknown) {
    permit(u, "macros");
    return this.repository.saveMacro(data);
  }
  @Delete("macros/:id") removeMacro(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "macros");
    return this.repository.removeMacro(key);
  }
  @Post("macros/:id/render") async render(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    return this.repository.render(u, key, data);
  }
  @Get("views") async views(@Current() u: User): Promise<ViewLibrary> {
    permit(u, "tickets");
    return this.repository.views(u);
  }
  @Post("views") async saveView(@Current() u: User, @Body() data: unknown) {
    permit(u, "tickets");
    const v = parse(view, data);
    return this.repository.saveView(u, v);
  }
  @Delete("views/:id") removeView(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.removeView(u, key);
  }
  @Get("collaboration/:id") async collaboration(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ): Promise<Collaboration> {
    permit(u, "tickets");
    return this.repository.collaboration(key);
  }
  @Post("collaboration/:id") async follow(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    const w = parse(followInput, data);
    return this.repository.follow(key, w);
  }
  @Get("activities") async activities(@Current() u: User) {
    permit(u, "tickets");
    return this.repository.activities(u);
  }
  @Post("activities/:ticket") add(
    @Current() u: User,
    @Param("ticket", ParseIntPipe) ticket: number,
    @Body() data: unknown,
  ) {
    permit(u, "tickets");
    const a = parse(task, data);
    return this.repository.add(u, ticket, a);
  }
  @Post("activity/:id/done") done(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.done(u, key);
  }
  @Get("notices") async notices(@Current() u: User): Promise<NotificationFeed> {
    if (u.role !== "customer") permit(u, "tickets");
    return this.repository.notices(u);
  }
  @Post("notices/read") async read(@Current() u: User) {
    return this.repository.read(u);
  }
  @Post("preferences") savePreferences(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    const p = parse(savePreferencesInput, data);
    return this.repository.savePreferences(u, p);
  }
  @Get("closing") closing(@Current() u: User) {
    staff(u, true);
    return this.repository.closing();
  }
  @Post("closing") policy(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const p = parse(policyInput, data);
    return this.repository.policy(u, p);
  }
}
