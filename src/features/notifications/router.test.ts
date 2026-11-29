import { describe, expect, it } from "vitest";
import { bookingRewardOrderId, notificationDestination } from "./router";

describe("notificationDestination", () => {
  it.each([
    "booking_accepted",
    "order_cancelled",
    "extension_applied",
    "modification_applied",
    "modification_rejected",
    "delivery_driver_received",
    "trip_started",
    "delivery_driver_delivered",
    "pickup_driver_received",
    "pickup_driver_in_way_for_store",
    "pickup_driver_delivered",
    "booking_closed",
    "booking_closed_with_refund",
  ])("opens booking details for %s", (action) => {
    expect(notificationDestination({ action, orderId: "304" }).path).toBe(
      "/account/bookings/304",
    );
  });

  it.each(["extension_payment_required", "modification_payment_required"])(
    "focuses payment for %s",
    (action) => {
      expect(notificationDestination({ action, orderId: "304" }).path).toBe(
        "/account/bookings/304?focus=payment",
      );
    },
  );

  it("routes wallet and refund actions to the wallet", () => {
    expect(
      notificationDestination({ action: "wallet_topup", orderId: null }).path,
    ).toBe("/account/wallet");
    expect(
      notificationDestination({ action: "booking_refund", orderId: null }).path,
    ).toBe("/account/wallet");
  });

  it.each([
    { action: null, orderId: null },
    { action: "booking_accepted", orderId: null },
    { action: "booking_accepted", orderId: "invalid" },
    { action: "unrecognised", orderId: "304" },
  ])("falls back safely for invalid payloads", (payload) => {
    expect(notificationDestination(payload).path).toBe(
      "/account/notifications",
    );
  });
});

describe("bookingRewardOrderId", () => {
  it("shows the earned points for a closed booking", () => {
    expect(
      bookingRewardOrderId({ action: "booking_closed", orderId: "304" }),
    ).toBe("304");
    expect(
      bookingRewardOrderId({ action: " BOOKING_CLOSED ", orderId: "304" }),
    ).toBe("304");
  });

  it.each([
    { action: "booking_closed_with_refund", orderId: "304" },
    { action: "booking_accepted", orderId: "304" },
    { action: "booking_closed", orderId: null },
    { action: "booking_closed", orderId: "invalid" },
    { action: null, orderId: "304" },
  ])("does not show it for %o", (payload) => {
    expect(bookingRewardOrderId(payload)).toBeNull();
  });
});
