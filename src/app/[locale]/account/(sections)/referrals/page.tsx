import { ReferralsPage } from "@/features/referrals";
import {
  getReferralProgram,
  getReferralRewardCondition,
} from "@/features/referrals/queries";
import { getRewardsSettings } from "@/features/settings/queries";

export default async function ReferralsRoute() {
  const [program, rewards, termsHtml] = await Promise.all([
    getReferralProgram(),
    getRewardsSettings(),
    getReferralRewardCondition(),
  ]);

  // The invite reward shown on the hero, the steps, and the terms dialog comes
  // from `referal_reword_value` in GET /settings. The terms text comes from
  // GET /referal-reword-condition.
  return (
    <ReferralsPage
      program={program}
      rewardPoints={rewards.referralRewardPoints}
      termsHtml={termsHtml}
    />
  );
}
