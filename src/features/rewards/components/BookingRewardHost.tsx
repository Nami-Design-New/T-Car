"use client";

import { useEffect, useState } from "react";
import { fromActionResult } from "@/shared/lib/result";
import { getBookingRewardAction } from "../actions";
import { useBookingRewardStore } from "../bookingRewardStore";
import type { BookingReward } from "../model";
import BookingRewardDialog from "./BookingRewardDialog";

export const BOOKING_REWARD_SHOWN_KEY = "tcar.bookingRewardShown";

function readShown(): string[] {
  const raw = window.localStorage.getItem(BOOKING_REWARD_SHOWN_KEY);
  const parsed: unknown = raw ? JSON.parse(raw) : [];
  return Array.isArray(parsed)
    ? parsed.filter((id): id is string => typeof id === "string")
    : [];
}

function alreadyShown(orderId: string): boolean {
  try {
    return readShown().includes(orderId);
  } catch {
    return false;
  }
}

function markShown(orderId: string) {
  try {
    // Keep the list short: only recent bookings can be tapped again.
    const next = [...readShown().filter((id) => id !== orderId), orderId];
    window.localStorage.setItem(
      BOOKING_REWARD_SHOWN_KEY,
      JSON.stringify(next.slice(-50)),
    );
  } catch {
    // Storage is optional; without it the dialog may show again.
  }
}

/**
 * Shows the booking-complete dialog (E13 points) once per closed booking,
 * when a `booking_closed` notification is opened. Mounted in the root layout
 * for signed-in users so the dialog survives the navigation to the booking.
 */
export default function BookingRewardHost() {
  const orderId = useBookingRewardStore((state) => state.orderId);
  const clear = useBookingRewardStore((state) => state.clear);
  const [loaded, setLoaded] = useState<{
    orderId: string;
    reward: BookingReward;
  } | null>(null);

  useEffect(() => {
    if (orderId === null) return;
    if (alreadyShown(orderId)) {
      clear();
      return;
    }
    let active = true;
    void (async () => {
      let reward: BookingReward | null = null;
      try {
        const result = fromActionResult(await getBookingRewardAction(orderId));
        if (result.ok) reward = result.data;
      } catch {
        reward = null;
      }
      if (!active) return;
      // Unknown order or a failed read: the navigation already happened, so
      // stay silent. A booking that earned 0 points still shows the dialog.
      if (reward === null) {
        clear();
        return;
      }
      markShown(orderId);
      setLoaded({ orderId, reward });
    })();
    return () => {
      active = false;
    };
  }, [orderId, clear]);

  if (orderId === null || loaded?.orderId !== orderId) return null;

  return (
    <BookingRewardDialog
      reward={loaded.reward}
      open
      onClose={() => {
        setLoaded(null);
        clear();
      }}
    />
  );
}
