import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseIntPipe,
} from "@nestjs/common";
import { Current, User } from "../core";
import { WorkspaceService } from "./workspace.service";
@Controller()
export class WorkspaceController {
  constructor(private service: WorkspaceService) {}
  @Get("articles") articles(@Query("category") category?: string) {
    return this.service.articles(category);
  }
  @Post("articles") article(@Current() u: User, @Body() data: unknown) {
    return this.service.article(u, data);
  }
  @Delete("articles/:id") removeArticle(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.removeArticle(u, id);
  }
  @Get("services") services() {
    return this.service.services();
  }
  @Post("services") save(@Current() u: User, @Body() data: unknown) {
    return this.service.service(u, data);
  }
  @Patch("services/:category") updateService(
    @Current() u: User,
    @Param("category") category: string,
    @Body() data: unknown,
  ) {
    return this.service.updateService(u, category, data);
  }
  @Delete("services/:category") removeService(
    @Current() u: User,
    @Param("category") category: string,
  ) {
    return this.service.removeService(u, category);
  }
  @Get("rules") rules(@Current() u: User) {
    return this.service.rules(u);
  }
  @Post("rules") rule(@Current() u: User, @Body() data: unknown) {
    return this.service.rule(u, data);
  }
  @Delete("rules/:category") removeRule(
    @Current() u: User,
    @Param("category") category: string,
  ) {
    return this.service.removeRule(u, category);
  }
}
