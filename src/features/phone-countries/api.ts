import { http } from "@/services/http/client";
import type { ApiPage } from "@/services/http/envelope";
import { IMAGES } from "@/shared/config/assets";
import { AppError } from "@/shared/lib/errors";
import type {
  CountryPage,
  CountryPageRequest,
  PhoneCountry,
} from "@/shared/lib/phone";

/** The contract `PhoneField` was built against (`loadCountries`); the mock implements it too. */
export interface PhoneCountriesApi {
  listCountries(request: CountryPageRequest): Promise<CountryPage>;
}

/** `GET /countries` item, as the backend sends it (docs/api/Auth-API.md §4.3). Never leaves this file as-is. */
export interface CountryDto {
  id: number;
  title: string;
  phone_code: string;
  image: string | null;
}

/**
 * A search that is a calling code ("+966", "966", "+9"). The backend's `search`
 * matches titles only, so these are filtered here (backend question Q10).
 */
const CALLING_CODE_SEARCH = /^\+?\d+$/;
/** One page that holds every country (TEST has 9). Revisit if the list passes 100. */
const ALL_COUNTRIES = 100;

/** The page to load next, or `null` on the last page. */
function nextPage(page: ApiPage<CountryDto>): number | null {
  const pagination = page.pagination;
  return pagination.current_page < pagination.last_page
    ? pagination.current_page + 1
    : null;
}

/** Backend item → the app's `PhoneCountry`. `iso2` is not provided by the API. */
function toPhoneCountry(country: CountryDto): PhoneCountry {
  return {
    id: String(country.id),
    name: country.title,
    countryCode: country.phone_code,
    flagUrl: country.image ?? IMAGES.flagPlaceholder.src,
  };
}

/**
 * `PhoneField` pages with an opaque string cursor; here it carries the
 * backend's page number. No cursor is the first page.
 */
function pageNumber(cursor: string | null): number {
  if (cursor === null) return 1;
  const page = Number(cursor);
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError("validation", "phoneCountries.invalidCursor");
  }
  return page;
}

// Public endpoint (no token, CORS allows GET), so the browser calls it
// directly with the page locale as Accept-Language.
export const phoneCountriesApi: PhoneCountriesApi = {
  async listCountries({ search, cursor = null, limit, signal }) {
    const term = search.trim();

    // Calling-code search: how PhoneField finds the flag for the current
    // number. Fetch every country and match the code locally. All matches are
    // returned (not `limit`), because PhoneField picks the exact one itself.
    if (CALLING_CODE_SEARCH.test(term)) {
      const digits = term.replace(/^\+/, "");
      const page = await http.get<ApiPage<CountryDto>>("/countries", {
        query: { per_page: ALL_COUNTRIES },
        signal,
      });
      return {
        items: page.data
          .filter((country) =>
            country.phone_code.replace(/^\+/, "").startsWith(digits),
          )
          .map(toPhoneCountry),
        nextCursor: null,
      };
    }

    // Browsing or a name search: the backend pages and filters. An empty
    // search is left out of the query (the client drops `undefined`).
    const page = await http.get<ApiPage<CountryDto>>("/countries", {
      query: {
        page: pageNumber(cursor),
        per_page: Math.max(1, Math.floor(limit)),
        search: term || undefined,
      },
      signal,
    });
    const next = nextPage(page);
    return {
      items: page.data.map(toPhoneCountry),
      nextCursor: next === null ? null : String(next),
    };
  },
};
