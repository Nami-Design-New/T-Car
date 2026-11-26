import "server-only";
import type { ApiEnvelope } from "@/services/http/envelope";
import {
  publicServerHttp,
  publicSiteServerHttp,
} from "@/services/http/server";
import { AppError } from "@/shared/lib/errors";
import { fail, ok, type Result } from "@/shared/lib/result";
import type {
  ContactMessage,
  HomeContent,
  HomePartner,
  HomeSlider,
  HomeWhyUsCard,
  FAQItem,
  JoinUsRequest,
} from "./model";

export interface HomeApi {
  getContent(locale: string): Promise<HomeContent>;
}

interface HomeSectionDto {
  sub_title: string;
  title: string;
  description: string;
}

interface HomeContentDto {
  hero: HomeSectionDto;
  partners: HomeSectionDto;
  why_us: HomeSectionDto & { image: string };
  support: HomeSectionDto;
  apps: HomeSectionDto;
  contacts: HomeSectionDto & {
    form_title: string;
    form_description: string;
  };
  join_us: { title: string; description: string; image: string };
  footer: { text: string };
}

export interface FaqsApi {
  listFaqs(locale: string): Promise<FAQItem[]>;
}

export interface PartnersApi {
  listPartners(locale: string): Promise<HomePartner[]>;
}

export interface WhyUsApi {
  listCards(locale: string): Promise<HomeWhyUsCard[]>;
}

export interface SlidersApi {
  listSliders(): Promise<HomeSlider[]>;
}

export interface ContactApi {
  /** Sends the message; success carries the backend's message for the toast. */
  sendMessage(message: ContactMessage): Promise<Result<null>>;
}

/** The company sizes come from the settings feature (GET /settings). */
export interface JoinUsApi {
  /** Sends a partner request; success carries the backend's message. */
  sendJoinRequest(request: JoinUsRequest): Promise<Result<null>>;
}

function mapHomeSection(section: HomeSectionDto) {
  return {
    eyebrow: section.sub_title,
    title: section.title,
    description: section.description,
  };
}

async function getContent(locale: string): Promise<HomeContent> {
  const response = await publicSiteServerHttp.get<ApiEnvelope<HomeContentDto>>("/home", {
    headers: { "Accept-Language": locale },
  });
  const { data } = response;
  return {
    hero: mapHomeSection(data.hero),
    partners: mapHomeSection(data.partners),
    whyUs: { ...mapHomeSection(data.why_us), image: data.why_us.image },
    support: mapHomeSection(data.support),
    apps: mapHomeSection(data.apps),
    contacts: {
      ...mapHomeSection(data.contacts),
      formTitle: data.contacts.form_title,
      formDescription: data.contacts.form_description,
    },
    joinUs: {
      title: data.join_us.title,
      description: data.join_us.description,
      image: data.join_us.image,
    },
    footer: { text: data.footer.text },
  };
}

export const homeApi: HomeApi = { getContent };

/** Success is body code 200 (201 accepted too); `data` is null. */
const isSuccessCode = (code: number) => code === 200 || code === 201;

interface FaqDto {
  id: string | number;
  question: string;
  answer: string;
}

async function listFaqs(locale: string): Promise<FAQItem[]> {
  const response = await publicServerHttp.get<ApiEnvelope<FaqDto[]>>("/faqs", {
    headers: { "Accept-Language": locale },
  });
  return response.data.map(({ id, question, answer }) => ({
    id: String(id),
    question,
    answer,
  }));
}

export const faqsApi: FaqsApi = { listFaqs };

interface PartnerDto {
  id: number;
  name: string;
  image_url: string;
}

/** GET /partners: public, localized names, no pagination (home-api.md). */
async function listPartners(locale: string): Promise<HomePartner[]> {
  const response = await publicSiteServerHttp.get<ApiEnvelope<PartnerDto[]>>(
    "/partners",
    { headers: { "Accept-Language": locale } },
  );
  return response.data.map(({ id, name, image_url }) => ({
    id: String(id),
    name,
    imageUrl: image_url,
  }));
}

export const partnersApi: PartnersApi = { listPartners };

interface WhyUsCardDto {
  id: number;
  image_url: string;
  title: string;
  description: string;
}

/** GET /why-us: public, localized copy, no pagination (home-api.md). */
async function listCards(locale: string): Promise<HomeWhyUsCard[]> {
  const response = await publicSiteServerHttp.get<ApiEnvelope<WhyUsCardDto[]>>(
    "/why-us",
    { headers: { "Accept-Language": locale } },
  );
  return response.data.map(({ id, title, description, image_url }) => ({
    id: String(id),
    title,
    description,
    imageUrl: image_url,
  }));
}

export const whyUsApi: WhyUsApi = { listCards };

interface SliderDto {
  id: number;
  image_url: string;
  order: number;
}

/**
 * GET /sliders is a public user-API endpoint. Its paginated envelope is
 * intentionally consumed as a whole: the hero displays every returned slide
 * in the backend's `order` sequence.
 */
async function listSliders(): Promise<HomeSlider[]> {
  const response = await publicServerHttp.get<ApiEnvelope<SliderDto[]>>("/sliders");
  return [...response.data]
    .sort((left, right) => left.order - right.order)
    .map(({ id, image_url }) => ({ id: String(id), imageUrl: image_url }));
}

export const slidersApi: SlidersApi = { listSliders };

/**
 * POST /contact-us as JSON. The endpoint is public, so no token is sent
 * (docs/api/contact-join-us-api.md R2). Optional fields are left out when blank.
 */
async function sendMessage({
  name,
  email,
  contactReason,
  bookingNumber,
  message,
}: ContactMessage): Promise<Result<null>> {
  try {
    const response = await publicServerHttp.post<ApiEnvelope<unknown>>(
      "/contact-us",
      {
        name,
        email,
        message,
        ...(contactReason ? { reason: contactReason } : {}),
        ...(bookingNumber ? { order_number: bookingNumber } : {}),
      },
    );
    if (!isSuccessCode(response.code)) {
      throw new AppError("server");
    }
    return ok(null, response.message);
  } catch (error) {
    return fail(error);
  }
}

export const contactApi: ContactApi = { sendMessage };

/**
 * POST /join-us as JSON, public (no token). The size goes as
 * `company_size_id` (Bruno's `size` is rejected) and the phone as its national
 * number; the API checks the Saudi format (§4.2).
 */
async function sendJoinRequest({
  name,
  phone,
  companyName,
  email,
  companySizeId,
}: JoinUsRequest): Promise<Result<null>> {
  try {
    const sizeId = Number(companySizeId);
    if (!Number.isSafeInteger(sizeId) || sizeId < 1) {
      throw new AppError(
        "validation",
        "joinUs.companySizeRequired",
        undefined,
        {
          companySizeId: "joinUs.companySizeRequired",
        },
      );
    }
    const response = await publicServerHttp.post<ApiEnvelope<unknown>>(
      "/join-us",
      {
        name,
        phone: phone.phone,
        company_name: companyName,
        email,
        company_size_id: sizeId,
      },
    );
    if (!isSuccessCode(response.code)) {
      throw new AppError("server");
    }
    return ok(null, response.message);
  } catch (error) {
    return fail(error);
  }
}

export const joinUsApi: JoinUsApi = { sendJoinRequest };
