import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { BookingsModule } from "../bookings/bookings.module";
import { GuidedRequestsModule } from "../guided-requests/guided-requests.module";
import { TimelineModule } from "../timeline/timeline.module";
import { ClientToDoController } from "./client-to-do.controller";
import { ClientToDoService } from "./client-to-do.service";

@Module({
  imports: [AuthModule, GuidedRequestsModule, BookingsModule, TimelineModule],
  controllers: [ClientToDoController],
  providers: [ClientToDoService],
})
export class ClientToDoModule {}
