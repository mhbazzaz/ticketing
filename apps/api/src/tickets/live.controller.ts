import { Current, User, permit } from "../core";
import { Controller, Sse } from "@nestjs/common";
import { LiveService } from "./live.service";
@Controller()
export class LiveController {
  constructor(private live: LiveService) {}
  @Sse("live") stream(@Current() user: User) {
    if (user.role !== "customer") permit(user, "tickets");
    return this.live.events(
      user.role === "customer" ? user.id : null,
      user.role === "agent" ? user.id : null,
    );
  }
}
