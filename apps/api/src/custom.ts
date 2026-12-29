import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  ParseIntPipe,
} from "@nestjs/common";
import { User, Current, staff, permit, parse } from "./core";
import { defineInput, addInput, agendaInput } from "./custom.dto";
import { CustomRepository } from "./custom.repository";

@Controller()
export class Custom {
  constructor(private repository: CustomRepository) {}
  @Get("layout") async layout(@Current() u: User) {
    return this.repository.layout(u);
  }
  @Post("layout/:kind") save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    return this.repository.save(kind, data);
  }
  @Get("print/:id") async print(
    @Current() u: User,
    @Param("id", ParseIntPipe) ticket: number,
  ) {
    if (u.role !== "customer") permit(u, "tickets");
    return this.repository.print(u, ticket);
  }
  @Get("modules") async modules(@Current() u: User) {
    permit(u, "modules");
    return this.repository.modules(u);
  }
  @Post("modules") define(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const m = parse(defineInput, data);
    return this.repository.define(m);
  }
  @Get("records/:module") async list(
    @Current() u: User,
    @Param("module", ParseIntPipe) module: number,
  ) {
    permit(u, "modules");
    return this.repository.list(u, module);
  }
  @Post("records/:module") async add(
    @Current() u: User,
    @Param("module", ParseIntPipe) module: number,
    @Body() data: unknown,
  ) {
    permit(u, "modules");
    const d = parse(addInput, data);
    if (d.ticket) permit(u, "tickets");
    return this.repository.add(u, module, d);
  }
  @Get("agenda") async agenda(@Current() u: User, @Query() data: unknown) {
    permit(u, "tickets");

    const f = parse(agendaInput, data);
    return this.repository.agenda(u, f);
  }
  @Get("field-report/:id") async report(
    @Current() u: User,
    @Param("id", ParseIntPipe) field: number,
  ) {
    permit(u, "reports");
    permit(u, "tickets");
    return this.repository.report(u, field);
  }
}
