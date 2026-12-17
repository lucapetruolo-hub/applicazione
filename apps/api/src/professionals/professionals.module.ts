import { ReviewPhotoCheckService } from "../reviews/review-photo-check";
import { CategoriesModule } from "../categories/categories.module";
import { SiteCountsModule } from "../site-counts/site-counts.module";
import { ProfessionalVerificationModule } from "../professional-verification/professional-verification.module";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { Module } from "@nestjs/common";
import { AgendaModule } from "../agenda/agenda.module";
import { AuthModule } from "../auth/auth.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { GuidedRequestsModule } from "../guided-requests/guided-requests.module";
import { ProfessionalMetricsModule } from "../professional-metrics/professional-metrics.module";
import { TimelineModule } from "../timeline/timeline.module";
import { ServiceNamesModule } from "../problem-match/service-names.module";
import { ProfessionalsController } from "./professionals.controller";
import { ProfessionalsService } from "./professionals.service";
import { AwayService } from "./away.service";
import { PersonalLinkService } from "./personal-link.service";
import { CoverImageCheckService } from "./cover-image-check";
import { CarePortfolioCheckService } from "./care-portfolio-check.service";

@Module({
  imports: [AuthModule, NotificationsModule, GuidedRequestsModule, ProfessionalMetricsModule, TimelineModule, SubscriptionsModule, ProfessionalVerificationModule, CategoriesModule, AgendaModule, SiteCountsModule, ServiceNamesModule],
  controllers: [ProfessionalsController],
  providers: [ProfessionalsService, AwayService, PersonalLinkService, CoverImageCheckService, ReviewPhotoCheckService, CarePortfolioCheckService],
  exports: [ProfessionalsService],
})
export class ProfessionalsModule {}
