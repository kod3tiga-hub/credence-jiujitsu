/**
 * Sign-up wording the academy may want to adjust. Everything else on the screens comes from the
 * database (classes, packages, the WhatsApp number) or is fixed interface wording. Change these here only.
 */

export const REGISTER_COPY = {
  /** Under the weight and height fields. */
  weightHeightWhy: "So coaches can pair you with training partners of a similar size and help you find a gi that fits.",
  /** The same line for a child. */
  childWeightHeightWhy: "So coaches can pair your child with partners of a similar size and help you find a gi that fits.",
} as const;

/**
 * The short summary above the signature. It only points at the Membership Terms and Privacy
 * Policy, which are the text that is signed.
 */
export const WAIVER_SUMMARY: readonly string[] = [
  "Brazilian Jiu-Jitsu is a contact sport. You train at your own risk and follow your coach's instructions.",
  "Tell the academy about any injury or health condition before you train.",
  "Class photos and videos may include you. You can opt out in your profile.",
  "Fees, freezes and cancellations follow the Membership Terms.",
  "We keep and use your details as the Privacy Policy describes.",
];

/* The head coach's welcome on the last screen is edited in Admin → Site Settings → Sign-Up
   Welcome (src/lib/signupWelcome.ts); the card stays hidden until it is filled in. */

/** A package to mark "Recommended" for first-timers. A plan id from Admin → Memberships → Plans. */
export const RECOMMENDED_FIRST_TIMER_PLAN_ID: string | null = null;

/** The WhatsApp text under the public "Join" buttons. */
export const TRIAL_WHATSAPP_MESSAGE = "Hi Credence! I'd like to try a free trial class before signing up. Which class and day would suit a beginner?";
