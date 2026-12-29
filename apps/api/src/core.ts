import { VisibilityRepository } from "./database/visibility.repository";
import {
  BadRequestException,
  ForbiddenException,
  Global,
  Module,
  createParamDecorator,
  ExecutionContext,
} from "@nestjs/common";
import { Database } from "./database/database";
import { z } from "zod";
import type { User } from "@desk/contracts";
export {
  Database,
  Connection,
  one,
  bindSql,
  pgCode,
} from "./database/database";
export { AbstractRepository } from "./database/abstract.repository";
export type { User };
export const Current = createParamDecorator(
  (_, ctx: ExecutionContext) => ctx.switchToHttp().getRequest().user,
);
export function staff(u: User, admin = false) {
  if (u.role === "customer" || (admin && u.role !== "admin"))
    throw new ForbiddenException();
}
export function parse<T>(schema: z.ZodType<T>, value: unknown) {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new BadRequestException("اطلاعات واردشده معتبر نیست");
  return result.data;
}
export const title = z.string().trim().min(2).max(180);
export const body = z.string().trim().min(1).max(12000);
export const id = z.number().int().positive().max(2147483647);
@Global()
@Module({
  providers: [Database, VisibilityRepository],
  exports: [Database, VisibilityRepository],
})
export class CoreModule {}

export function permit(u: User, right: string) {
  if (
    u.role !== "admin" &&
    (u.role !== "agent" || !u.permissions?.includes(right))
  )
    throw new ForbiddenException();
}
