import { Controller, Get, Query, Header } from "@nestjs/common";
import { Current, User } from "../core";
import { ReportsService } from "./reports.service";
@Controller("reports")
export class ReportsController {
  constructor(private service: ReportsService) {}
  @Get("dashboard") dashboard(@Current() u: User) {
    return this.service.dashboard(u);
  }
  @Get() summary(@Current() u: User, @Query() data: unknown) {
    return this.service.summary(u, data);
  }
  @Get("csv")
  @Header("Content-Type", "text/csv; charset=utf-8")
  @Header("Content-Disposition", 'attachment; filename="report.csv"')
  csv(@Current() u: User, @Query() data: unknown) {
    return this.service.csv(u, data);
  }
}
