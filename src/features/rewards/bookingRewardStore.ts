"use client";

import { create } from "zustand";

interface BookingRewardState {
  /** The closed booking whose earned points to show, if any. */
  orderId: string | null;
  request: (orderId: string) => void;
  clear: () => void;
}

/**
 * Asks `BookingRewardHost` (root layout) to show the booking-complete dialog
 * after a `booking_closed` notification. Written only from browser event
 * handlers, so the module store on the server stays empty.
 */
export const useBookingRewardStore = create<BookingRewardState>()((set) => ({
  orderId: null,
  request: (orderId) => set({ orderId }),
  clear: () => set({ orderId: null }),
}));

/** Requests the booking-complete dialog for a closed booking. */
export function requestBookingReward(orderId: string) {
  useBookingRewardStore.getState().request(orderId);
}
