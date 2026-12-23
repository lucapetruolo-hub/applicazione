import { Module } from "@nestjs/common";
import { CloudinaryModule } from "../cloudinary/cloudinary.module";
import { JobContentRetentionService } from "./job-content-retention.service";

@Module({ imports: [CloudinaryModule], providers: [JobContentRetentionService] })
export class JobContentRetentionModule {}
