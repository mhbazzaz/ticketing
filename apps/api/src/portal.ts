import {
  Body,
  Controller,
  Get,
  Post,
  Delete,
  Param,
  ParseIntPipe,
  SetMetadata,
  StreamableFile,
  BadRequestException,
} from "@nestjs/common";
import { User, staff, Current, parse } from "./core";
import { brand, contract, bulletin } from "./portal.dto";
import { PortalRepository } from "./portal.repository";

@Controller()
export class Portal {
  constructor(private repository: PortalRepository) {}
  @SetMetadata("public", true) @Get("branding") branding() {
    return this.repository.branding();
  }
  @Get("portal") async home(@Current() u: User) {
    return this.repository.home(u);
  }
  @Post("portal/settings") save(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const b = parse(brand, data);
    return this.repository.save(b);
  }
  @Post("portal/contracts") addContract(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    const c = parse(contract, data);
    if (c.ends < c.starts) throw new BadRequestException();
    return this.repository.addContract(c);
  }
  @Post("portal/news") news(@Current() u: User, @Body() data: unknown) {
    staff(u, true);
    const n = parse(bulletin, data);
    if (n.ends < n.starts) throw new BadRequestException();
    return this.repository.news(n);
  }
  @Post("portal/files") async upload(
    @Current() u: User,
    @Body() data: unknown,
  ) {
    staff(u, true);
    return this.repository.upload(data);
  }
  @Get("portal/files/:id") async download(
    @Current() u: User,
    @Param("id", ParseIntPipe) key: number,
  ) {
    const f = await this.repository.download(u, key);
    return new StreamableFile(f.content, {
      type: "application/octet-stream",
      disposition:
        "attachment; filename*=UTF-8''" + encodeURIComponent(f.filename),
    });
  }
  @Delete("portal/:kind/:id") remove(
    @Current() u: User,
    @Param("kind") kind: string,
    @Param("id", ParseIntPipe) key: number,
  ) {
    staff(u, true);
    return this.repository.remove(kind, key);
  }
}
