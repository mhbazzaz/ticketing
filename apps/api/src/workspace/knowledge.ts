import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  SetMetadata,
  ParseIntPipe,
  ForbiddenException,
  StreamableFile,
} from "@nestjs/common";
import { User, Current, staff, permit, parse } from "../core";
import {
  publish,
  edit,
  draft,
  suggestion,
  saveCatalogInput,
  decideInput,
  eventInput,
} from "./knowledge.dto";
import { KnowledgeRepository } from "./knowledge.repository";
const publicRoute = SetMetadata("public", true);
@Controller()
export class Knowledge {
  constructor(private repository: KnowledgeRepository) {}
  @Get("articles") async list(
    @Current() u: User,
    @Query("category") category?: string,
    @Query("manage") manage?: string,
  ) {
    return this.repository.list(u, category, manage);
  }
  @Get("knowledge/reply/:id") async replyArticles(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.replyArticles(key);
  }
  @Post("knowledge/suggest") byText(@Current() u: User, @Body() data: unknown) {
    return this.suggest(u, data);
  }
  @Get("knowledge/suggest") async suggest(
    @Current() u: User,
    @Query() raw: unknown,
  ) {
    const f = parse(suggestion, raw);
    return this.repository.suggest(u, f);
  }
  @Get("knowledge/catalog") async catalog(@Current() u: User) {
    return this.repository.catalog(u);
  }
  @Post("knowledge/catalog") saveCatalog(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    const f = parse(saveCatalogInput, data);
    return this.repository.saveCatalog(f);
  }
  @Post("articles") async save(@Current() u: User, @Body() data: unknown) {
    if (!edit(u)) throw new ForbiddenException();
    const a = parse(draft, data);
    if (!publish(u) && !["review", "draft"].includes(a.state))
      throw new ForbiddenException();
    return this.repository.save(u, a);
  }
  @Post("knowledge/:id/decision") decide(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    if (!publish(u)) throw new ForbiddenException();
    const d = parse(decideInput, data);
    return this.repository.decide(u, key, d);
  }
  @Delete("articles/:id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return this.repository.remove(key);
  }
  @Get("knowledge/:id/image") async media(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    const item = await this.repository.media(u, key);
    return new StreamableFile(item.content, { type: item.mime });
  }
  @publicRoute @Get("help/image/:id") async publicImage(
    @Param("id", ParseIntPipe) key: number,
  ) {
    const item = await this.repository.publicImage(key);
    return new StreamableFile(item.content, { type: item.mime });
  }
  @publicRoute @Get("help") async help(
    @Query("collection") collection?: string,
    @Query("slug") slug?: string,
  ) {
    return this.repository.help(collection, slug);
  }
  @Post("knowledge/:id/event") async event(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() raw: unknown,
  ) {
    const e = parse(eventInput, raw);
    return this.repository.event(u, key, e);
  }
  @Get("knowledge/links/:id") async links(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "tickets");
    return this.repository.links(key);
  }
  @Get("knowledge/metrics") async metrics(@Current() u: User) {
    permit(u, "reports");
    return this.repository.metrics(u);
  }
}
