import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
  Delete,
} from "@nestjs/common";
import { Current, User } from "../core";
import { SurveysService } from "./surveys.service";
@Controller("surveys")
export class SurveysController {
  constructor(private service: SurveysService) {}
  @Get() list(@Current() u: User) {
    return this.service.list(u);
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    return this.service.save(u, data);
  }
  @Delete(":id") close(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.close(u, id);
  }
  @Get("completed/:id") completed(
    @Current() u: User,
    @Param("id", ParseIntPipe) ticket: number,
  ) {
    return this.service.completed(u, ticket);
  }
  @Get(":id") results(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.results(u, id);
  }
  @Post(":id") submit(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
    @Body() data: unknown,
  ) {
    return this.service.submit(u, id, data);
  }
}
