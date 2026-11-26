import "server-only";
import type { ApiPage } from "@/services/http/envelope";
import { publicServerHttp } from "@/services/http/server";
import { toPage, type Page } from "@/shared/lib/pagination";
import type { Airport, Country, RentalSearchOptions, Station } from "./model";

export interface RentalSearchApi {
  listAirports(request: LookupRequest): Promise<Page<Airport>>;
  listStations(request: LookupRequest): Promise<Page<Station>>;
  listCountries(request: LookupRequest): Promise<Page<Country>>;
  getOptions(locale?: string): Promise<RentalSearchOptions>;
}

export interface LookupRequest {
  page: number;
  perPage: number;
  search?: string;
  locale?: string;
}

interface AirportDto {
  id: number;
  title: string;
  city: { id: number; title: string };
}

interface StationDto {
  id: number;
  title: string;
}

interface CountryDto {
  id: number;
  title: string;
  image: string;
}

async function listOptions<T, M>(
  path: string,
  map: (value: T) => M,
  { page, perPage, search, locale }: LookupRequest,
): Promise<Page<M>> {
  const query = new URLSearchParams({
    page: String(page),
    per_page: String(perPage),
  });
  if (search?.trim()) query.set("search", search.trim());
  const response = await publicServerHttp.get<ApiPage<T>>(
    `${path}?${query}`,
    locale ? { headers: { "Accept-Language": locale } } : undefined,
  );
  return toPage(response.data.map(map), response.pagination);
}

const listAirports = (request: LookupRequest) =>
  listOptions(
    "/airports",
    ({ id, title, city }: AirportDto): Airport => ({
      id,
      airport: title,
      city: city.title,
    }),
    request,
  );

const listStations = (request: LookupRequest) =>
  listOptions(
    "/train-stations",
    ({ id, title }: StationDto): Station => ({
      id,
      station: title,
    }),
    request,
  );

const listCountries = (request: LookupRequest) =>
  listOptions(
    "/countries",
    ({ id, title, image }: CountryDto): Country => ({
      id,
      name: title,
      flag: image,
    }),
    request,
  );

async function getOptions(locale?: string): Promise<RentalSearchOptions> {
  const [airports, stations, countries] = await Promise.all([
    listAirports({ page: 1, perPage: 20, locale }),
    listStations({ page: 1, perPage: 20, locale }),
    listCountries({ page: 1, perPage: 20, locale }),
  ]);
  return { airports, stations, countries };
}

export const rentalSearchApi: RentalSearchApi = {
  listAirports,
  listStations,
  listCountries,
  getOptions,
};
