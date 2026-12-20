import { Global, Module } from "@nestjs/common";
import { GeocodingService } from "./geocoding.service";
import { AddressSuggestionsController } from "./address-suggestions.controller";
import { AddressSuggestionsService } from "./address-suggestions.service";
import { PlaceLookupService } from "./place-lookup.service";
import { CityAreaService } from "./city-area.service";
import { PlaceLookupController } from "./place-lookup.controller";
import { StaticMapController } from "./static-map.controller";
import { StaticMapService } from "./static-map.service";

@Global()
@Module({
  controllers: [AddressSuggestionsController, StaticMapController, PlaceLookupController],
  providers: [GeocodingService, AddressSuggestionsService, StaticMapService, PlaceLookupService, CityAreaService],
  exports: [GeocodingService, PlaceLookupService, CityAreaService],
})
export class GeocodingModule {}
