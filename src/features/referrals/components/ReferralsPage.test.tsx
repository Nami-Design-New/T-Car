import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/shared/test/render";
import ReferralsPage from "./ReferralsPage";

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/shared/hooks/useNotify", () => ({ useNotify: () => notify }));

vi.mock("@/i18n/navigation", () => ({
  Link: ({ href, ...props }: React.ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));

const program = { code: "TCAR-A7K9", rewardPoints: 500 };
const rewardPoints = 1000;

function renderPage() {
  const user = userEvent.setup();
  renderWithIntl(
    <ReferralsPage program={program} rewardPoints={rewardPoints} />,
  );
  return { user };
}

describe("ReferralsPage", () => {
  it("shows the invite code, the settings reward, and the three steps", () => {
    renderPage();
    expect(screen.getByText("TCAR-A7K9")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Earn 1000 points" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(
      screen.getByText("1000 points after their first eligible booking."),
    ).toBeInTheDocument();
  });

  it("links to the invite history", () => {
    renderPage();
    expect(screen.getByRole("link", { name: "My invites" })).toHaveAttribute(
      "href",
      "/account/referrals/history",
    );
  });

  it("copies the code and confirms with a toast", async () => {
    const { user } = renderPage();
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(writeText).toHaveBeenCalledWith("TCAR-A7K9");
    expect(notify.success).toHaveBeenCalledWith("Invite code copied");
  });

  it("keeps the copy label when the clipboard is not available", async () => {
    const { user } = renderPage();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("denied"),
    );

    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(notify.error).toHaveBeenCalledWith(
      "Copying is not available in this browser. Select the code and copy it.",
    );
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });

  it("opens the share dialog with a WhatsApp link that carries the code", async () => {
    const { user } = renderPage();
    await user.click(screen.getByRole("button", { name: "Share invite" }));

    const dialog = screen.getByRole("dialog", { name: "Share the invite" });
    const whatsapp = within(dialog).getByRole("link", { name: "WhatsApp" });
    expect(whatsapp.getAttribute("href")).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(decodeURIComponent(whatsapp.getAttribute("href")!)).toContain(
      "TCAR-A7K9",
    );
    expect(whatsapp).toHaveAttribute("target", "_blank");
  });

  it("opens the terms dialog and closes it", async () => {
    const { user } = renderPage();
    await user.click(
      screen.getByRole("button", { name: "Invite reward terms" }),
    );

    const dialog = screen.getByRole("dialog", { name: "Invite reward terms" });
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(4);
    expect(
      within(dialog).getByText(
        "1000 points are added to your balance after your friend completes their first eligible booking.",
      ),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("shows the backend terms instead of the static list when provided", async () => {
    const user = userEvent.setup();
    renderWithIntl(
      <ReferralsPage
        program={program}
        rewardPoints={rewardPoints}
        termsHtml="<p>Backend reward terms</p>"
      />,
    );
    await user.click(
      screen.getByRole("button", { name: "Invite reward terms" }),
    );

    const dialog = screen.getByRole("dialog", { name: "Invite reward terms" });
    expect(within(dialog).getByText("Backend reward terms")).toBeInTheDocument();
    expect(within(dialog).queryAllByRole("listitem")).toHaveLength(0);
  });
});
