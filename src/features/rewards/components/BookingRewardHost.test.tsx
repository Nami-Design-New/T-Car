import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/shared/test/render";
import {
  requestBookingReward,
  useBookingRewardStore,
} from "../bookingRewardStore";
import BookingRewardHost, {
  BOOKING_REWARD_SHOWN_KEY,
} from "./BookingRewardHost";

const { getBookingRewardAction } = vi.hoisted(() => ({
  getBookingRewardAction: vi.fn(),
}));
vi.mock("../actions", () => ({ getBookingRewardAction }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props} />
  ),
}));

const reward = { earnedPoints: 200, tierPoints: 5000, balance: 4500 };

describe("BookingRewardHost", () => {
  beforeEach(() => {
    window.localStorage.clear();
    useBookingRewardStore.getState().clear();
    getBookingRewardAction.mockReset();
    getBookingRewardAction.mockResolvedValue({ ok: true, data: reward });
  });

  it("stays closed until a closed booking asks for it", () => {
    renderWithIntl(<BookingRewardHost />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getBookingRewardAction).not.toHaveBeenCalled();
  });

  it("shows the booking's earned points once per booking", async () => {
    renderWithIntl(<BookingRewardHost />);
    act(() => requestBookingReward("304"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(getBookingRewardAction).toHaveBeenCalledWith("304");
    expect(screen.getAllByText("+200")).toHaveLength(2);
    expect(screen.getByText("Tier points: 5,000 points")).toBeInTheDocument();
    expect(
      JSON.parse(window.localStorage.getItem(BOOKING_REWARD_SHOWN_KEY)!),
    ).toEqual(["304"]);

    await userEvent.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(useBookingRewardStore.getState().orderId).toBeNull();

    act(() => requestBookingReward("304"));
    await waitFor(() =>
      expect(useBookingRewardStore.getState().orderId).toBeNull(),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(getBookingRewardAction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an unknown booking", { ok: true, data: null }],
    ["a failed read", { ok: false, error: { kind: "network" } }],
  ])("stays silent for %s", async (_name, result) => {
    getBookingRewardAction.mockResolvedValue(result);
    renderWithIntl(<BookingRewardHost />);
    act(() => requestBookingReward("304"));
    await waitFor(() =>
      expect(useBookingRewardStore.getState().orderId).toBeNull(),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(BOOKING_REWARD_SHOWN_KEY)).toBeNull();
  });

  it("shows a booking that earned 0 points", async () => {
    getBookingRewardAction.mockResolvedValue({
      ok: true,
      data: { earnedPoints: 0, tierPoints: 5000, balance: 4500 },
    });
    renderWithIntl(<BookingRewardHost />);
    act(() => requestBookingReward("306"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getAllByText("+0")).toHaveLength(2);
  });

  it("still shows when storage is unavailable", async () => {
    const getItem = vi
      .spyOn(Storage.prototype, "getItem")
      .mockImplementation(() => {
        throw new Error("blocked");
      });
    renderWithIntl(<BookingRewardHost />);
    act(() => requestBookingReward("305"));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    getItem.mockRestore();
  });
});
