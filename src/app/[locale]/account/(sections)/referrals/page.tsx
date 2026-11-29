import { ReferralsPage } from "@/features/referrals";
import { getReferralProgram } from "@/features/referrals/queries";
import { getRewardsSettings } from "@/features/settings/queries";

export default async function ReferralsRoute() {
  const [program, rewards] = await Promise.all([
    getReferralProgram(),
    getRewardsSettings(),
  ]);

  // The invite reward shown on the hero, the steps, and the terms dialog comes
  // from `referal_reword_value` in GET /settings.
  return (
    <ReferralsPage
      program={program}
      rewardPoints={rewards.referralRewardPoints}
    />
  );
}
