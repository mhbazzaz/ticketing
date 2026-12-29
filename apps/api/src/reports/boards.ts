import {
  Controller,
  Get,
  Post,
  Body,
  Delete,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import { Current, User, permit, parse } from "../core";
import { board } from "./boards.dto";
import { BoardsRepository } from "./boards.repository";

@Controller("boards")
export class Boards {
  constructor(private repository: BoardsRepository) {}
  @Get() async list(@Current() u: User) {
    permit(u, "reports");
    return this.repository.list(u);
  }
  @Post() save(@Current() u: User, @Body() data: unknown) {
    permit(u, "reports");
    const b = parse(board, data);
    return this.repository.save(u, b);
  }
  @Delete(":id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) n: number,
  ) {
    permit(u, "reports");
    return this.repository.remove(u, n);
  }
  @Post("query") async query(@Current() u: User, @Body() data: unknown) {
    permit(u, "reports");
    return this.repository.query(u, data);
  }
}
