import "server-only";
import type { ApiEnvelope } from "@/services/http/envelope";
import { serverHttp } from "@/services/http/server";
import { env } from "@/shared/config/env";
import { fail, ok, type Result } from "@/shared/lib/result";
import type { SavedLocation } from "@/shared/lib/location";
import type { PhoneFieldValue } from "@/shared/lib/phone";
import type { ProfileChanges, UserProfile } from "./model";
import { accountMock } from "./api.mock";

export interface AccountApi {
  getProfile(): Promise<UserProfile>;
  updateProfile(profile: ProfileChanges): Promise<Result<ProfileChanges>>;
  /** Sends a code to a new phone number; also used to resend it. */
  sendPhoneCode(phone: PhoneFieldValue): Promise<Result<void>>;
  /** Confirms the new phone number with the code that was sent to it. */
  verifyPhone(phone: PhoneFieldValue, code: string): Promise<Result<string>>;
  uploadLicense(file: File): Promise<Result<string>>;
  deleteAccount(): Promise<Result<null>>;
}

interface ProfileUserDto {
  name: string;
  email: string;
  phone: string;
  phone_code: string;
  birth_date: string;
  license: Record<string, unknown> | null;
  /** Saved location; null until the customer picks one. Read leniently. */
  latitude?: unknown;
  longitude?: unknown;
  region?: unknown;
  address_name?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

function toUserProfile(user: ProfileUserDto): UserProfile {
  const licenseUrl =
    isRecord(user.license) && typeof user.license.license === "string"
      ? user.license.license
      : undefined;
  return {
    fullName: user.name,
    email: user.email,
    birthDate: user.birth_date,
    phone: `${user.phone_code}${user.phone}`,
    licenseUploaded: user.license !== null,
    ...(licenseUrl ? { licenseUrl: toLicenseUrl(licenseUrl) } : {}),
    location: toSavedLocation(user),
  };
}

/** `"24.71360000"` (or a number) to a coordinate within `limit`, else null. */
function toCoordinate(value: unknown, limit: number): number | null {
  const number =
    typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : typeof value === "number"
        ? value
        : NaN;
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

const toOptionalText = (value: unknown) =>
  typeof value === "string" && value.trim() !== "" ? value : undefined;

/**
 * The profile's saved location; null when the coordinates are null (no
 * location yet) or unreadable. The Arabic region is kept as it is.
 */
function toSavedLocation(user: ProfileUserDto): SavedLocation | null {
  const lat = toCoordinate(user.latitude, 90);
  const lng = toCoordinate(user.longitude, 180);
  if (lat === null || lng === null) return null;
  const address = toOptionalText(user.address_name);
  const region = toOptionalText(user.region);
  return {
    lat,
    lng,
    ...(address ? { address } : {}),
    ...(region ? { region } : {}),
  };
}

/** Backend responses may contain an absolute URL or a path under the API host. */
function toLicenseUrl(reference: string): string {
  try {
    return new URL(reference, env.serverApiUrl).toString();
  } catch {
    return reference;
  }
}

interface LicenseDto {
  id: number | string;
  user_id: number | string;
  license: string;
  created_at: string;
}

async function getProfile(): Promise<UserProfile> {
  const response = await serverHttp.get<ApiEnvelope<{ user: ProfileUserDto }>>(
    "/profile",
  );
  return toUserProfile(response.data.user);
}

async function updateProfile(
  profile: ProfileChanges,
): Promise<Result<ProfileChanges>> {
  try {
    const response = await serverHttp.put<
      ApiEnvelope<{ user: Pick<ProfileUserDto, "name" | "email" | "birth_date"> }>
    >(
      "/update-profile",
      {
        name: profile.fullName,
        email: profile.email,
        birth_date: profile.birthDate,
      },
    );
    const user = response.data.user;
    return ok(
      { fullName: user.name, email: user.email, birthDate: user.birth_date },
      response.message,
    );
  } catch (error) {
    return fail(error);
  }
}

async function sendPhoneCode(phone: PhoneFieldValue): Promise<Result<void>> {
  try {
    const response = await serverHttp.post<ApiEnvelope<null>>(
      "/auth/request-otp",
      {
        phone: phone.phone,
        phone_code: phone.countryCode,
        otp_type: "change_phone",
      },
    );
    return ok(undefined, response.message);
  } catch (error) {
    return fail(error);
  }
}

async function verifyPhone(
  phone: PhoneFieldValue,
  code: string,
): Promise<Result<string>> {
  try {
    const response = await serverHttp.post<ApiEnvelope<{ user: ProfileUserDto }>>(
      "/auth/verify-otp",
      {
        phone: phone.phone,
        phone_code: phone.countryCode,
        otp: code,
        otp_type: "change_phone",
      },
    );
    return ok(toUserProfile(response.data.user).phone, response.message);
  } catch (error) {
    return fail(error);
  }
}

async function uploadLicense(file: File): Promise<Result<string>> {
  try {
    const formData = new FormData();
    formData.set("license", file);
    const response = await serverHttp.post<ApiEnvelope<LicenseDto>>(
      "/license",
      formData,
    );
    return ok(toLicenseUrl(response.data.license), response.message);
  } catch (error) {
    return fail(error);
  }
}

async function deleteAccount(): Promise<Result<null>> {
  try {
    const response =
      await serverHttp.delete<ApiEnvelope<null>>("/delete-account");
    return ok(null, response.message);
  } catch (error) {
    return fail(error);
  }
}

/** Profile reads, edits, phone OTP operations, and license upload are live. */
export const accountApi: AccountApi = {
  ...accountMock,
  getProfile,
  updateProfile,
  sendPhoneCode,
  verifyPhone,
  uploadLicense,
  deleteAccount,
};
