import {
  Body,
  Controller,
  Get,
  Module,
  Post,
  Delete,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import { z } from "zod";
import {
  Database,
  Current,
  User,
  staff,
  parse,
  title,
  body,
  id,
  one,
} from "./core";
@Controller("articles")
class Articles {
  constructor(private db: Database) {}
  @Get() async list() {
    return (await this.db.query("select * from articles order by id desc"))
      .rows;
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    staff(u);
    const a = parse(z.object({ title, body, category: title }), data);
    return one<{ id: number }>(
      this.db,
      "insert into articles(title,body,category) values($1,$2,$3) on conflict(title) do update set body=$2,category=$3 returning id",
      [a.title, a.body, a.category],
    );
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return one<{ id: number }>(
      this.db,
      "delete from articles where id=$1 returning id",
      [key],
    );
  }
}
@Controller("rules")
class Routing {
  constructor(private db: Database) {}
  @Get() async list(@Current() u: User) {
    staff(u, true);
    return (await this.db.query("select * from rules")).rows;
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const r = parse(
      z.object({
        category: title,
        agent: id,
        hours: id.max(720),
        followup: id.max(720).default(8),
        resolution: id.max(8760).default(72),
      }),
      data,
    );
    return one<{ category: string }>(
      this.db,
      `insert into rules(category,agent,hours,followup,resolution) select $1,id,$3,$4,$5 from users where id=$2 and role!='customer' on conflict(category) do update set agent=$2,hours=$3,followup=$4,resolution=$5 returning category`,
      [r.category, r.agent, r.hours, r.followup, r.resolution],
    );
  }
  @Delete(":category") remove(
    @Current() u: User,
    @Param("category") category: string,
  ) {
    staff(u, true);
    return one<{ category: string }>(
      this.db,
      "delete from rules where category=$1 returning category",
      [category],
    );
  }
}
@Module({ controllers: [Routing] })
export class RoutingModule {}
@Module({ controllers: [Articles] })
export class KnowledgeModule {}
@Controller("services")
class Catalog {
  constructor(private db: Database) {}
  @Get() async list() {
    return (await this.db.query("select * from services order by category"))
      .rows;
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const r = parse(
      z.object({
        category: title,
        description: title,
        field: z.string().trim().max(80).default(""),
      }),
      data,
    );
    return one<{ category: string }>(
      this.db,
      "insert into services(category,description,field) values($1,$2,$3) on conflict(category) do update set description=$2,field=$3 returning category",
      [r.category, r.description, r.field],
    );
  }
}
@Module({ controllers: [Catalog] })
export class CatalogModule {}
