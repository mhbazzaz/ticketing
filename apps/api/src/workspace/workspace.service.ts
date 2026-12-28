import { Injectable } from "@nestjs/common";
import { User, staff, parse, permit } from "../core";
import * as dto from "./workspace.dto";
import { WorkspaceRepository } from "./workspace.repository";
@Injectable()
export class WorkspaceService {
  constructor(private repo: WorkspaceRepository) {}
  articles(category?: string) {
    return this.repo.articles(
      parse(dto.article.shape.category.optional(), category),
    );
  }
  article(u: User, data: unknown) {
    permit(u, "publish");
    return this.repo.article(parse(dto.article, data));
  }
  removeArticle(u: User, id: number) {
    staff(u, true);
    return this.repo.removeArticle(id);
  }
  services() {
    return this.repo.services();
  }
  service(u: User, data: unknown) {
    staff(u, true);
    return this.repo.service(parse(dto.service, data));
  }
  updateService(u: User, category: string, data: unknown) {
    staff(u, true);
    return this.repo.updateService(category, parse(dto.service, data));
  }
  removeService(u: User, category: string) {
    staff(u, true);
    return this.repo.removeService(category);
  }
  rules(u: User) {
    staff(u, true);
    return this.repo.rules();
  }
  rule(u: User, data: unknown) {
    staff(u, true);
    return this.repo.rule(parse(dto.rule, data));
  }
  removeRule(u: User, category: string) {
    staff(u, true);
    return this.repo.removeRule(category);
  }
}
