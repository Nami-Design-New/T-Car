import "server-only";

import { auth } from "@/auth";
import type { ReferralHistory, ReferralProgram } from "./model";
import { referralsApi } from "./api";
import { protectedRead } from "@/services/http/session";
import { AppError } from "@/shared/lib/errors";

export function getReferralProgram(): Promise<ReferralProgram> {
  return protectedRead(async () => {
    const session = await auth();
    if (!session?.user?.id) throw new AppError("unauthorized");

    return referralsApi.getProgram(session.user.id);
  });
}

/** The invite reward terms (sanitized HTML); empty when none are set. */
export function getReferralRewardCondition(): Promise<string> {
  return protectedRead(() => referralsApi.getRewardCondition());
}

export function getReferralHistory(page = 1): Promise<ReferralHistory> {
  return protectedRead(async () => {
    const session = await auth();
    if (!session?.user?.id) throw new AppError("unauthorized");

    return referralsApi.getHistory(session.user.id, page);
  });
}
