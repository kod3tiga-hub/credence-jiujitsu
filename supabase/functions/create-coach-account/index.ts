import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";
import { removeNewAccount } from "../_shared/removeNewAccount.ts";

// Create a COACH account.
//
// A coach is not a member account. An admin creates the login the way a sub-admin is
// created - email + initial password - and the coach then signs in. This function does
// both halves in one request so there is never a coach profile without its login, or a
// login without its profile:
//
//  1. the email is a real address and not registered yet;
//  2. auth.admin.createUser (email_confirm) → handle_new_user writes the `users` row;
//  3. INSERT coaches with user_id → trg_sync_coach_role derives user_roles 'coach'.
//     The role is NEVER written here - the trigger owns it.
//
// If step 3 fails the account from step 2 is removed again - the self members row that
// trg_create_self_member wrote, then the login (removeNewAccount) - so nothing is left behind.
//
// Admin-only: a moderator holding the /admin/coaches grant can edit coach
// profiles but cannot create logins, the same rule as create-managed-admin.
//
// The password is either typed by the admin or generated here. A generated one is returned
// exactly once and never stored; there is no admin reset for a coach password afterwards -
// the coach uses "Forgot password?" with the real address registered here.

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

// Same generator as reset-member-password and bulk-import-members: 14 characters, no
// look-alikes (I l O 0 1) because it gets read out loud or pasted into WhatsApp. The fixed
// tail satisfies the app's own rule (8+, upper, lower, digit, symbol).
const TEMP_PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const generateTempPassword = () => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const core = Array.from(bytes, (b) => TEMP_PASSWORD_CHARS[b % TEMP_PASSWORD_CHARS.length]).join("");
  return `${core}7aZ!`;
};

// Mirror of src/lib/passwordPolicy.ts (strongPasswordSchema). A typed password is checked
// here too - the form's checklist is a convenience, not the gate.
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_LENGTH = 72;
const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";
const isStrongPassword = (v: string) =>
  v.length >= PASSWORD_MIN_LENGTH &&
  v.length <= PASSWORD_MAX_LENGTH &&
  /[a-z]/.test(v) &&
  /[A-Z]/.test(v) &&
  /[0-9]/.test(v) &&
  [...v].some((c) => PASSWORD_SYMBOLS.includes(c));

// The bulk importer's placeholder domain. Such an address can never receive a reset link,
// and a coach has no admin reset - so it would be a login nobody can ever recover.
const PLACEHOLDER_DOMAIN = "@legacy.credence.local";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COACH_BELT_RANKS = new Set(["white", "blue", "purple", "brown", "black", "coral", "red"]);

// Same slug rule as CoachesManager's toSlug().
const toSlug = (value: string) =>
  value.toLowerCase().trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

// Same result as src/lib/sanitize.ts sanitizeText(): plain text, whitespace collapsed.
const sanitizeText = (value: string) => value.replace(/<[^>]*>/g, "").trim().replace(/\s+/g, " ");

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req, { forbiddenMessage: "Only an admin can create a coach account" });
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    const { user, adminClient } = auth;

    const body = await req.json().catch(() => ({}));
    const fullName = typeof body?.full_name === "string" ? sanitizeText(body.full_name) : "";
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const beltRank = typeof body?.belt_rank === "string" ? body.belt_rank : "";
    const providedPassword = typeof body?.password === "string" ? body.password : "";

    if (fullName.length < 2 || fullName.length > 100) {
      return json({ error: "Name must be 2–100 characters" }, 400);
    }
    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
      return json({ error: "Enter a valid email address" }, 400);
    }
    if (email.endsWith(PLACEHOLDER_DOMAIN)) {
      return json({ error: "Use the coach's real email address — a placeholder can never receive a reset link" }, 400);
    }
    if (!COACH_BELT_RANKS.has(beltRank)) {
      return json({ error: "Invalid belt rank" }, 400);
    }
    if (providedPassword && !isStrongPassword(providedPassword)) {
      return json({
        error: "Password must be at least 8 characters and include an uppercase letter, a lowercase letter, a number, and a symbol",
      }, 400);
    }

    const slug = toSlug(fullName);
    if (!slug) return json({ error: "The name must contain at least one letter or number" }, 400);

    // 1. Email not registered yet
    // Checked against `users` first for a clear message; createUser below is the real
    // guard (it also covers an auth user whose profile row is missing).
    const { data: existingUser } = await adminClient
      .from("users")
      .select("id")
      // ilike for case; `%` and `_` are legal in an address, so escape them.
      .ilike("email", email.replace(/[\\%_]/g, "\\$&"))
      .limit(1)
      .maybeSingle();
    if (existingUser) return json({ error: "This email is already registered" }, 409);

    // The profile slug is UNIQUE; refuse before creating a login we would have to undo.
    const { data: slugTaken } = await adminClient
      .from("coaches")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();
    if (slugTaken) {
      return json({ error: "A coach profile with this name already exists" }, 409);
    }

    // 2. Create the login
    const passwordToSet = providedPassword || generateTempPassword();
    const returnPassword = !providedPassword;

    const { data: authData, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password: passwordToSet,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      // Read by the users-INSERT notification triggers, which fire before the coaches row
      // exists: a coach login is not a new member, so it gets no "New Member" / welcome.
      // app_metadata is service-role only, so a self-signup cannot forge it.
      app_metadata: { account_type: "coach" },
    });
    if (createError || !authData?.user) {
      console.error("create-coach-account auth error:", createError);
      const alreadyExists = /already|exists|registered/i.test(createError?.message ?? "");
      return json(
        { error: alreadyExists ? "This email is already registered" : "Failed to create the login" },
        alreadyExists ? 409 : 400,
      );
    }
    const newUserId = authData.user.id;

    // 3. Create the coach profile, linked to the login
    const { count: coachCount } = await adminClient
      .from("coaches")
      .select("id", { count: "exact", head: true });

    const { data: coach, error: coachError } = await adminClient
      .from("coaches")
      .insert({
        full_name: fullName,
        name: fullName,
        slug,
        belt_rank: beltRank,
        belt_degree: 0,
        is_active: true,
        order: coachCount ?? 0,
        specializations: [],
        certifications: [],
        user_id: newUserId,
      })
      .select("id")
      .single();

    if (coachError || !coach) {
      console.error("create-coach-account profile error:", coachError);
      // Never leave a login without its coach profile behind - nor its self members row,
      // which a bare deleteUser would leave ownerless (members FKs are ON DELETE SET NULL).
      await removeNewAccount(adminClient, newUserId, "create-coach-account");
      const slugClash = (coachError as { code?: string } | null)?.code === "23505";
      return json(
        { error: slugClash ? "A coach profile with this name already exists" : "Failed to create the coach profile" },
        slugClash ? 409 : 500,
      );
    }

    await adminClient.from("activity_logs").insert({
      user_id: user.id,
      // The By column: written with the service role, so the database cannot see who acted.
      actor_id: user.id,
      action: "created_coach_account",
      entity_type: "coaches",
      entity_id: coach.id,
      details: {
        message: `Admin created the coach account ${fullName} (${email})`,
        coach_user_id: newUserId,
        generated_password: returnPassword,
        happened_at: new Date().toISOString(),
      },
    });

    // The password is returned only when the server generated it, exactly once.
    return json({
      success: true,
      coach_id: coach.id,
      user_id: newUserId,
      full_name: fullName,
      email,
      ...(returnPassword ? { temporary_password: passwordToSet } : {}),
    });
  } catch (error) {
    console.error("create-coach-account error:", error);
    return json({ error: "Internal server error" }, 500);
  }
}));
