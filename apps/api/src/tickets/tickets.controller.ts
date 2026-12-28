import {
  Body,
  Controller,
  Get,
  Query,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  StreamableFile,
} from "@nestjs/common";
import { Current, User } from "../core";
import { Tickets } from "./tickets.service";
@Controller("tickets")
export class TicketController {
  constructor(private tickets: Tickets) {}
  @Get("queue") queue(@Current() u: User, @Query() data: unknown) {
    return this.tickets.queue(u, data);
  }
  @Get("active-count") active(@Current() u: User) {
    return this.tickets.active(u);
  }
  @Get() list(@Current() u: User) {
    return this.tickets.list(u);
  }
  @Post() open(@Current() u: User, @Body() data: unknown) {
    return this.tickets.open(u, data);
  }
  @Get(":id") async detail(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Query() query: unknown,
  ) {
    return this.tickets.detail(u, key, query);
  }
  @Get(":id/files/:mid") async download(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Param("mid", ParseIntPipe) mid: number,
  ) {
    const file = await this.tickets.download(u, key, mid);
    return new StreamableFile(file.attachment, {
      type: "application/octet-stream",
      disposition:
        "attachment; filename*=UTF-8''" + encodeURIComponent(file.filename),
    });
  }
  @Patch(":id") update(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    return this.tickets.update(u, key, data);
  }
  @Post(":id/messages") reply(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    return this.tickets.reply(u, key, data);
  }
  @Post(":id/score") rate(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    return this.tickets.rate(u, key, data);
  }
}
