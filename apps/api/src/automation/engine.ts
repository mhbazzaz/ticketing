import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import { Current, User, staff, permit, parse } from "../core";
import { skillsInput } from "./engine.dto";
import { EngineRepository } from "./engine.repository";

@Controller("engine")
export class Engine {
  constructor(private repository: EngineRepository) {}
  @Get() async list(@Current() u: User) {
    staff(u, true);
    return this.repository.list();
  }
  @Post("skills") async skills(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const f = parse(skillsInput, data);
    return this.repository.skills(f);
  }
  @Post() async create(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    return this.repository.create(u, data);
  }
  @Post(":id/enabled") enable(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
    @Body() data: unknown,
  ) {
    staff(u, true);
    return this.repository.enable(key, data);
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return this.repository.remove(key);
  }
  @Get("pending/:id") async pending(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    permit(u, "approve");
    return this.repository.pending(u, key);
  }
}
