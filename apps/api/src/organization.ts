import { StreamableFile } from "@nestjs/common";
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
} from "@nestjs/common";
import { Current, User, staff, permit } from "./core";
import type { Organization, Tag, IntakeField } from "@desk/contracts";
import { OrganizationRepository } from "./organization.repository";

@Controller()
export class OrganizationController {
  constructor(private repository: OrganizationRepository) {}
  @Get("organization") async organization(
    @Current() u: User,
  ): Promise<Organization> {
    staff(u, true);
    return this.repository.organization();
  }
  @Get("tags") async tags(@Current() u: User): Promise<Tag[]> {
    permit(u, "tickets");
    return this.repository.tags();
  }
  @Get("field-file/:id/:field") async file(
    @Current() u: User,
    @Param("id", ParseIntPipe) ticket: number,
    @Param("field", ParseIntPipe) field: number,
  ) {
    if (u.role !== "customer") permit(u, "tickets");
    const row = await this.repository.file(u, ticket, field);
    return new StreamableFile(row.content, {
      type: "application/octet-stream",
      disposition:
        "attachment; filename*=UTF-8''" + encodeURIComponent(row.answer),
    });
  }
  @Get("fields") async fields(@Current() u: User): Promise<IntakeField[]> {
    if (u.role !== "customer") permit(u, "tickets");
    return this.repository.fields(u);
  }
  @Delete("tags/:id") remove(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return this.repository.remove(key);
  }
  @Post("organization/:kind") async save(
    @Current() u: User,
    @Param("kind") kind: string,
    @Body() data: unknown,
  ) {
    staff(u, true);
    return this.repository.save(kind, data);
  }
}
