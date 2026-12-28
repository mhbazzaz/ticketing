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
import { AutomationService } from "./automation.service";
@Controller("automation")
export class AutomationController {
  constructor(private service: AutomationService) {}
  @Get() list(@Current() u: User) {
    return this.service.list(u);
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    return this.service.save(u, data);
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.service.remove(u, id);
  }
  @Post("holidays/:day") add(@Current() u: User, @Param("day") day: string) {
    return this.service.holiday(u, day);
  }
  @Delete("holidays/:day") removeDay(
    @Current() u: User,
    @Param("day") day: string,
  ) {
    return this.service.holiday(u, day, true);
  }
  @Post("decision/:id") decide(
    @Current() u: User,
    @Param("id", ParseIntPipe) id: number,
    @Body() data: unknown,
  ) {
    return this.service.decide(u, id, data);
  }
  @Post("check") check(@Current() u: User) {
    return this.service.check(u);
  }
}
