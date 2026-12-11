import { Global, Module } from "@nestjs/common";
import { CloudinaryService } from "./cloudinary.service";
import { PrivateMediaController } from "./private-media.controller";

@Global()
@Module({
  controllers: [PrivateMediaController],
  providers: [CloudinaryService],
  exports: [CloudinaryService],
})
export class CloudinaryModule {}
