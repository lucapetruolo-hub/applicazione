import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { AdminModule } from "../admin/admin.module";
import { AuditLogModule } from "../audit-log/audit-log.module";
import { CategoriesModule } from "../categories/categories.module";
import { AdminProblemMatchController, ProblemMatchController, ServiceNamesController } from "./problem-match.controller";
import { ProblemMatchService } from "./problem-match.service";
import { UncountedSearcher } from "./uncounted-searcher";
import { ProblemMatchAdminService } from "./problem-match-admin.service";
import { ProblemExamplesService } from "./problem-examples.service";
import { ProblemTakeoverService } from "./problem-takeover.service";
import { ServiceCatalogService } from "./service-catalog.service";
import { ServiceNamesModule } from "./service-names.module";
import { RequestBoardModule } from "../request-board/request-board.module";

@Module({
  imports: [AuthModule, AdminModule, AuditLogModule, CategoriesModule, ServiceNamesModule, RequestBoardModule],
  controllers: [ProblemMatchController, ServiceNamesController, AdminProblemMatchController],
  providers: [UncountedSearcher, ServiceCatalogService, ProblemMatchService, ProblemMatchAdminService, ProblemTakeoverService, ProblemExamplesService],
  // Le proposte da approvare in Admin usano gli stessi servizi dei pulsanti di "Mestieri richiesti".
  exports: [ServiceNamesModule, ProblemExamplesService, ProblemMatchAdminService, ProblemMatchService],
})
export class ProblemMatchModule {}
