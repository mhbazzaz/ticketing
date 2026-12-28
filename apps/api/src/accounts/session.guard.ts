import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccountsService } from "./accounts.service";
@Injectable()
export class SessionGuard {
  constructor(
    private service: AccountsService,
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
    return true;
  }
}
