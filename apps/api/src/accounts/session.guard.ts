import { VisibilityRepository } from "../database/visibility.repository";
import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { NotFoundException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccountsService } from "./accounts.service";
@Injectable()
export class SessionGuard {
  constructor(
    private service: AccountsService,
    private visibility: VisibilityRepository,
    private reflector: Reflector,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    if (this.reflector.get("provider", ctx.getHandler())) return true;
    if (req.method !== "GET" && req.headers["x-desk"] !== "1")
      throw new UnauthorizedException();
    if (this.reflector.get("public", ctx.getHandler())) return true;
    if (!req.cookies.sid) throw new UnauthorizedException();
    req.user = await this.service.current(req.cookies.sid);
    if (!req.user) throw new UnauthorizedException();
    if (req.user.role === "agent") {
      const route = String(req.route.path);
      const key =
        /^\/?(viewing|collaboration|activities|callback|automation\/decision|engine\/pending|knowledge\/(reply|links))\//.test(
          route,
        )
          ? (req.params.id ?? req.params.ticket)
          : req.body?.ticket;
      if (
        key != null &&
        (!Number.isSafeInteger(Number(key)) ||
          Number(key) < 1 ||
          Number(key) > 2147483647 ||
          !(await this.visibility.canViewTicket(req.user.id, Number(key))))
      )
        throw new NotFoundException();
    }
    return true;
  }
}
