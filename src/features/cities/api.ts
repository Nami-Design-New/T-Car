import "server-only";
import type { ApiEnvelope } from "@/services/http/envelope";
import { publicServerHttp } from "@/services/http/server";
import { IMAGES } from "@/shared/config/assets";
import type { City } from "./model";

export interface CitiesApi {
  listCities(locale: string): Promise<City[]>;
}

interface CityDto {
  id: number;
  city_name: string;
  city_image: string | null;
  region: string;
  cars_count: number;
}

/** TEST has 21 cities; one page holds them all (docs/api/cities-api.md §3.1). */
const CITIES_PER_PAGE = 100;

/** GET /cities: public, localized names; `region` stays Arabic. */
async function listCities(locale: string): Promise<City[]> {
  const response = await publicServerHttp.get<ApiEnvelope<CityDto[]>>(
    `/cities?per_page=${CITIES_PER_PAGE}`,
    { headers: { "Accept-Language": locale } },
  );
  return response.data.map(
    ({ id, city_name, city_image, region, cars_count }) => ({
      id: String(id),
      name: city_name,
      region,
      image: city_image || IMAGES.imageFallback.src,
      carsAvailable: cars_count,
    }),
  );
}

export const citiesApi: CitiesApi = { listCities };
