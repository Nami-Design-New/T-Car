import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActionResult } from "@/shared/lib/result";
import { renderWithIntl } from "@/shared/test/render";
import type { AppNotification } from "../model";
import { useNotificationStore } from "../notificationStore";

const { markNotificationReadAction, notify, router, loaderStart } = vi.hoisted(
  () => ({
    markNotificationReadAction:
      vi.fn<(id: string) => Promise<ActionResult<void>>>(),
    notify: { success: vi.fn(), error: vi.fn() },
    router: { push: vi.fn(), refresh: vi.fn() },
    loaderStart: vi.fn(),
  }),
);

vi.mock("../actions", () => ({
  markNotificationReadAction,
  markAllNotificationsReadAction: vi.fn(),
  deleteNotificationAction: vi.fn(),
  getNotificationsAction: vi.fn(),
}));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => notify }));
vi.mock("nextjs-toploader", () => ({
  useTopLoader: () => ({ start: loaderStart }),
}));
vi.mock("@/i18n/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/account/notifications",
}));

import NotificationsTab from "./NotificationsTab";

const notification = (
  overrides: Partial<AppNotification>,
): AppNotification => ({
  id: "1",
  title: "Booking accepted",
  message: "Your booking was accepted",
  action: "booking_accepted",
  orderId: "304",
  createdAt: "2026-11-01 10:00:00",
  read: false,
  ...overrides,
});

const renderTab = (items: AppNotification[]) =>
  renderWithIntl(
    <NotificationsTab
      initialPage={{ items, page: 1, lastPage: 1, total: items.length }}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  useNotificationStore.getState().setUnreadCount(3);
});

describe("NotificationsTab", () => {
  it("marks a row read optimistically and navigates without a refresh", async () => {
    markNotificationReadAction.mockResolvedValue({ ok: true, data: undefined });
    renderTab([notification({})]);

    await userEvent.click(screen.getByText("Booking accepted"));

    expect(screen.queryByLabelText("Unread notification")).toBeNull();
    expect(useNotificationStore.getState().unreadCount).toBe(2);
    expect(markNotificationReadAction).toHaveBeenCalledWith("1");
    expect(router.push).toHaveBeenCalledWith("/account/bookings/304");
    expect(router.refresh).not.toHaveBeenCalled();
    expect(notify.success).not.toHaveBeenCalled();
  });

  it("rolls the row and the bell back when marking read fails", async () => {
    markNotificationReadAction.mockResolvedValue({
      ok: false,
      error: { kind: "network" },
    });
    renderTab([notification({ action: null, orderId: null })]);

    await userEvent.click(screen.getByText("Booking accepted"));

    await waitFor(() => expect(notify.error).toHaveBeenCalled());
    expect(screen.getByLabelText("Unread notification")).toBeTruthy();
    expect(useNotificationStore.getState().unreadCount).toBe(3);
  });

  it("does not navigate for a row whose target is the current page", async () => {
    markNotificationReadAction.mockResolvedValue({ ok: true, data: undefined });
    renderTab([notification({ action: null, orderId: null })]);

    await userEvent.click(screen.getByText("Booking accepted"));

    expect(router.push).not.toHaveBeenCalled();
    expect(loaderStart).not.toHaveBeenCalled();
    expect(markNotificationReadAction).toHaveBeenCalledWith("1");
  });

  it("does not mark an already read row again", async () => {
    renderTab([notification({ read: true })]);

    await userEvent.click(screen.getByText("Booking accepted"));

    expect(markNotificationReadAction).not.toHaveBeenCalled();
    expect(useNotificationStore.getState().unreadCount).toBe(3);
    expect(router.push).toHaveBeenCalledWith("/account/bookings/304");
  });
});
