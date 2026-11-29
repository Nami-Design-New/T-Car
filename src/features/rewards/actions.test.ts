import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/shared/lib/errors";
import { fail, ok } from "@/shared/lib/result";
import {
  getBookingRewardAction,
  getRedemptionQuoteAction,
  getRewardCardsPageAction,
  redeemRewardAction,
} from "./actions";

const {
  authMock,
  redeemMock,
  cardsPageMock,
  quoteMock,
  bookingRewardMock,
  reportErrorMock,
} = vi.hoisted(() => ({
  authMock: vi.fn(),
  redeemMock: vi.fn(),
  cardsPageMock: vi.fn(),
  quoteMock: vi.fn(),
  bookingRewardMock: vi.fn(),
  reportErrorMock: vi.fn(),
}));

vi.mock("@/shared/lib/report", () => ({ reportError: reportErrorMock }));

vi.mock("@/auth", () => ({ auth: authMock }));
vi.mock("./api", () => ({
  rewardsApi: {
    redeem: redeemMock,
    getCardsPage: cardsPageMock,
    getRedemptionQuote: quoteMock,
    getBookingReward: bookingRewardMock,
  },
}));

describe("getRewardCardsPageAction", () => {
  beforeEach(() => {
    authMock.mockReset();
    cardsPageMock.mockReset();
    authMock.mockResolvedValue({ user: { id: "customer-1" } });
  });

  it("loads the selected E10 page and serializes the result", async () => {
    const page = { items: [], page: 2, lastPage: 2, total: 10 };
    cardsPageMock.mockResolvedValue(page);
    await expect(getRewardCardsPageAction(2, "used")).resolves.toEqual({
      ok: true,
      data: page,
    });
    expect(cardsPageMock).toHaveBeenCalledWith("customer-1", 2, "used");
  });

  it("rejects invalid page/filter and a missing session", async () => {
    await expect(getRewardCardsPageAction(0, "all")).resolves.toMatchObject({
      ok: false,
      error: { kind: "validation" },
    });
    await expect(
      getRewardCardsPageAction(1, "wrong" as never),
    ).resolves.toMatchObject({ ok: false, error: { kind: "validation" } });
    authMock.mockResolvedValue(null);
    await expect(getRewardCardsPageAction(1, "all")).resolves.toMatchObject({
      ok: false,
      error: { kind: "unauthorized" },
    });
    expect(cardsPageMock).not.toHaveBeenCalled();
  });
});

describe("getRedemptionQuoteAction", () => {
  beforeEach(() => {
    authMock.mockReset();
    quoteMock.mockReset();
    reportErrorMock.mockReset();
    authMock.mockResolvedValue({ user: { id: "customer-1" } });
  });

  it("passes the card id and authenticated user to E11 and serializes the quote", async () => {
    const quote = {
      balanceBefore: 4000,
      pointsCost: 1000,
      balanceAfter: 3000,
      tierName: "Gold",
    };
    quoteMock.mockResolvedValue(quote);

    await expect(getRedemptionQuoteAction("5")).resolves.toEqual({
      ok: true,
      data: quote,
    });
    expect(quoteMock).toHaveBeenCalledWith("customer-1", "5");
  });

  it("rejects a missing session or an invalid id before calling the service", async () => {
    authMock.mockResolvedValue(null);
    await expect(getRedemptionQuoteAction("5")).resolves.toMatchObject({
      ok: false,
      error: { kind: "unauthorized" },
    });

    authMock.mockResolvedValue({ user: { id: "customer-1" } });
    await expect(getRedemptionQuoteAction("")).resolves.toMatchObject({
      ok: false,
      error: { kind: "validation", code: "rewards.cardUnavailable" },
    });
    expect(quoteMock).not.toHaveBeenCalled();
  });

  it("serializes a validation error with the backend message", async () => {
    quoteMock.mockRejectedValue(
      new AppError("validation", undefined, 400, undefined, {
        serverMessage: "You do not have enough replaceable points.",
      }),
    );

    const result = await getRedemptionQuoteAction("5");

    expect(result).toMatchObject({
      ok: false,
      error: {
        kind: "validation",
        status: 400,
        serverMessage: "You do not have enough replaceable points.",
      },
    });
    if (!result.ok) expect(result.error).not.toBeInstanceOf(AppError);
    expect(reportErrorMock).toHaveBeenCalledWith(expect.any(AppError), {
      scope: "rewards.quote",
    });
  });
});

describe("redeemRewardAction", () => {
  beforeEach(() => {
    authMock.mockReset();
    redeemMock.mockReset();
    reportErrorMock.mockReset();
    authMock.mockResolvedValue({ user: { id: "customer-1" } });
  });

  it("passes only the card id and authenticated user to the service", async () => {
    const receipt = {
      card: {
        id: "redeemed-50",
        code: "TCAR-30S-Q9LD",
        discountAmount: 50,
        status: "active" as const,
      },
      pointsCost: 1000,
      balanceBefore: 4000,
      balanceAfter: 3000,
      tierPoints: 12000,
    };
    redeemMock.mockResolvedValue(ok(receipt));

    const result = await redeemRewardAction("discount-50");

    expect(redeemMock).toHaveBeenCalledWith("customer-1", "discount-50");
    expect(result).toEqual({ ok: true, data: receipt });
  });

  it("rejects a missing session before calling the service", async () => {
    authMock.mockResolvedValue(null);

    const result = await redeemRewardAction("discount-50");

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "unauthorized" },
    });
    expect(redeemMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid id before calling the service", async () => {
    const result = await redeemRewardAction("");

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "validation", code: "rewards.cardUnavailable" },
    });
    expect(redeemMock).not.toHaveBeenCalled();
  });

  it("serializes service failures without an AppError instance", async () => {
    redeemMock.mockResolvedValue(
      fail(new AppError("conflict", "rewards.insufficientPoints")),
    );

    const result = await redeemRewardAction("discount-200");

    expect(result).toMatchObject({
      ok: false,
      error: { kind: "conflict", code: "rewards.insufficientPoints" },
    });
    if (!result.ok) expect(result.error).not.toBeInstanceOf(AppError);
  });

  it("maps a rejected service call to a plain error and reports it", async () => {
    redeemMock.mockRejectedValueOnce(
      new AppError("network", "rewards.unavailable"),
    );

    const network = await redeemRewardAction("discount-50");

    expect(network).toMatchObject({
      ok: false,
      error: { kind: "network", code: "rewards.unavailable" },
    });
    if (!network.ok) expect(network.error).not.toBeInstanceOf(AppError);
    expect(reportErrorMock).toHaveBeenCalledWith(expect.any(AppError), {
      scope: "rewards.redeem",
    });

    redeemMock.mockRejectedValueOnce(new Error("boom"));

    expect(await redeemRewardAction("discount-50")).toMatchObject({
      ok: false,
      error: { kind: "unknown" },
    });
    expect(reportErrorMock).toHaveBeenCalledTimes(2);
  });
});

describe("getBookingRewardAction", () => {
  beforeEach(() => {
    authMock.mockReset();
    bookingRewardMock.mockReset();
    reportErrorMock.mockReset();
    authMock.mockResolvedValue({ user: { id: "customer-1" } });
  });

  it("returns the booking's earned points", async () => {
    const reward = { earnedPoints: 200, tierPoints: 5000, balance: 4500 };
    bookingRewardMock.mockResolvedValue(reward);
    await expect(getBookingRewardAction("304")).resolves.toEqual({
      ok: true,
      data: reward,
    });
    expect(bookingRewardMock).toHaveBeenCalledWith("customer-1", "304");
  });

  it("returns null for an unknown booking and keeps a 0-point booking", async () => {
    bookingRewardMock.mockResolvedValueOnce(null);
    await expect(getBookingRewardAction("999")).resolves.toEqual({
      ok: true,
      data: null,
    });
    const none = { earnedPoints: 0, tierPoints: 5000, balance: 4500 };
    bookingRewardMock.mockResolvedValueOnce(none);
    await expect(getBookingRewardAction("305")).resolves.toEqual({
      ok: true,
      data: none,
    });
  });

  it("rejects a malformed id and a missing session, and reports failures", async () => {
    await expect(getBookingRewardAction("../1")).resolves.toMatchObject({
      ok: false,
      error: { kind: "validation" },
    });
    authMock.mockResolvedValue(null);
    await expect(getBookingRewardAction("304")).resolves.toMatchObject({
      ok: false,
      error: { kind: "unauthorized" },
    });
    expect(bookingRewardMock).not.toHaveBeenCalled();
    authMock.mockResolvedValue({ user: { id: "customer-1" } });
    bookingRewardMock.mockRejectedValue(new AppError("network"));
    await expect(getBookingRewardAction("304")).resolves.toMatchObject({
      ok: false,
      error: { kind: "network" },
    });
    expect(reportErrorMock).toHaveBeenCalledTimes(3);
  });
});
