import { KnowledgeRepository } from "./knowledge.repository";
import { Knowledge } from "./knowledge";
import { Module } from "@nestjs/common";
import { WorkspaceController } from "./workspace.controller";
import { WorkspaceService } from "./workspace.service";
import { WorkspaceRepository } from "./workspace.repository";
@Module({
  imports: [],
  controllers: [Knowledge, WorkspaceController],
  providers: [KnowledgeRepository, WorkspaceRepository, WorkspaceService],
  exports: [WorkspaceService],
})
export class WorkspaceModule {}
