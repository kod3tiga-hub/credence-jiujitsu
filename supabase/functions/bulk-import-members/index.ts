import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { getCorsHeaders, withCors } from "../_shared/cors.ts";
import { requireAdmin } from "../_shared/requireAdmin.ts";
import { removeNewAccount } from "../_shared/removeNewAccount.ts";
import { type CleanRow, type ImportMode, validateChildRow, validateRow } from "./validateRow.ts";
import { PHONE_ALREADY_REGISTERED, phoneKey } from "./phoneKey.ts";

// Creates member accounts for two admin actions: mode "single" - Add Member (real email required);
// mode "import" - Import Legacy Members: members who trained before go-live, with their REAL start
// date in joined_at so reports don't count them as new.
//
// Each row gets a real auth account, as in create-coach-account:
//  1. validateRow checks and normalizes the row - the dialog's checks are a convenience;
//  2. duplicates (email / phone / name+DOB) against existing users AND the same batch are reported
//     back instead of created;
//  3. auth.admin.createUser with the profile in user_metadata, so handle_new_user writes it and
//     trg_create_self_member copies it into the account's own members row;
//  4. belt + joined_at are set on users (service_role is exempt from the belt guard) and on that row;
//  5. if step 4 fails, the account is removed again, so there is never a login without its profile.
//
// Families (import mode): a child is a members row (no login) linked to the account by a VERIFIED
// guardian relationship (the academy vouches for its own records). If the parent already has an
// account, the children are attached to it instead of the row being reported as a duplicate.
//
// Admin-only.

// Origin comes from the SITE_URL secret; see _shared/cors.ts.
const corsHeaders = getCorsHeaders("POST, OPTIONS");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const normName = (v?: string | null) => (v || "").trim().toLowerCase().replace(/\s+/g, " ");

const placeholderEmail = () =>
  `legacy.${crypto.randomUUID().slice(0, 8)}.${Date.now().toString(36)}@legacy.credence.local`;

/** Today in Asia/Jakarta, YYYY-MM-DD. */
const todayJakarta = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

// A temporary password an admin has to read out or paste into WhatsApp, so it avoids
// look-alike characters (I l O 0 1) and ends with a fixed digit+upper+symbol tail that
// satisfies the app's own password rule (8+, upper, lower, digit, symbol).
const TEMP_PASSWORD_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
const randomPassword = () => {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const core = Array.from(bytes, (b) => TEMP_PASSWORD_CHARS[b % TEMP_PASSWORD_CHARS.length]).join("");
  return `${core}7aZ!`;
};

type RowResult = {
  row: number;
  name: string;
  /** "existing": the guardian already had an account - their children were attached to it. */
  status: "created" | "duplicate" | "error" | "existing";
  kind?: "account" | "child";
  /** The guardian's name, on a child's result. */
  family?: string;
  reason?: string;
  /** Only on "created": the credentials the admin hands to the member. Shown once. */
  email?: string;
  temp_password?: string;
  user_id?: string;
  /** For the WhatsApp hand-over of the sign-in details. */
  phone?: string;
};

serve(withCors(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const auth = await requireAdmin(req);
    if (!auth.ok) return json({ error: auth.error }, auth.status);
    const { user, adminClient } = auth;

    const body = await req.json().catch(() => ({}));
    const mode: ImportMode = body?.mode === "single" ? "single" : "import";
    type Family = { account: unknown; children: unknown[] };
    // `members` (a flat list, Add Member and older dialogs) is a list of families with no children.
    const families: Family[] = Array.isArray(body?.families)
      ? body.families.map((f: { account?: unknown; children?: unknown[] }) => ({
        account: f?.account ?? {},
        children: Array.isArray(f?.children) ? f.children : [],
      }))
      : (Array.isArray(body?.members) ? body.members : []).map((m: unknown) => ({ account: m, children: [] }));
    const acceptTerms = mode === "import" && body?.accept_terms === true;
    const termsVersion = typeof body?.terms_version === "string" ? String(body.terms_version).slice(0, 20) : "import";
    const rowCount = families.reduce((n, f) => n + 1 + f.children.length, 0);
    if (families.length === 0) return json({ error: "No members provided" }, 400);
    if (rowCount > 500) return json({ error: "Too many rows (max 500 per import)" }, 400);
    const rows = families.map((f) => f.account);
    const today = todayJakarta();

    // Existing users and child members for duplicate detection
    // Paged: a plain select stops at the API's row limit (1000).
    const pageAll = async <T>(table: string, columns: string, filter?: (q: any) => any): Promise<T[]> => {
      const out: T[] = [];
      for (let from = 0; ; from += 1000) {
        let q = adminClient.from(table).select(columns).range(from, from + 999);
        if (filter) q = filter(q);
        const { data, error } = await q;
        if (error) throw error;
        out.push(...((data || []) as T[]));
        if (!data || data.length < 1000) return out;
      }
    };
    const existing = await pageAll<{ id: string; email: string | null; phone: string | null; full_name: string | null; date_of_birth: string | null }>(
      "users", "id, email, phone, full_name, date_of_birth");
    const emailSet = new Set<string>();
    const emailToId = new Map<string, string>();
    const phoneSet = new Set<string>();
    const nameDobSet = new Set<string>();
    for (const u of existing) {
      if (u.email) {
        emailSet.add(String(u.email).trim().toLowerCase());
        emailToId.set(String(u.email).trim().toLowerCase(), u.id);
      }
      // The unique index's key (users_phone_unique), so 0812… and +62812… are one number.
      if (phoneKey(u.phone)) phoneSet.add(phoneKey(u.phone));
      if (u.full_name) nameDobSet.add(`${normName(u.full_name)}|${u.date_of_birth || ""}`);
    }
    const existingChildren = mode === "import"
      ? await pageAll<{ full_name: string | null; date_of_birth: string | null }>(
        "members", "full_name, date_of_birth", (q) => q.eq("member_type", "child"))
      : [];
    const childNameDob = new Set(existingChildren.map((m) => `${normName(m.full_name)}|${m.date_of_birth || ""}`));

    /** Whether an account has this phone key right now (the createUser race, see below). */
    const phoneTakenNow = async (key: string) => {
      const { data } = await adminClient.from("users").select("phone").like("phone", `%${key}`).limit(50);
      return (data || []).some((u: { phone: string | null }) => phoneKey(u.phone) === key);
    };

    // within-batch duplicate guards
    const seenEmail = new Set<string>();
    const seenPhone = new Set<string>();
    const seenNameDob = new Set<string>();

    const results: RowResult[] = [];
    let created = 0;

    let childrenCreated = 0;
    // The children of family `i`, once its guardian account is known (or could not be made).
    const addChildren = async (i: number, guardianId: string | null, guardianName: string, why = "") => {
      for (const rawChild of families[i].children) {
        const label = String((rawChild as { full_name?: string })?.full_name || "").trim() || "Child";
        if (!guardianId) {
          results.push({ row: i, name: label, status: "error", kind: "child", family: guardianName, reason: why || "The guardian's account could not be made" });
          continue;
        }
        const check = validateChildRow(rawChild, today);
        if (!check.ok) {
          results.push({ row: i, name: label, status: "error", kind: "child", family: guardianName, reason: check.reason });
          continue;
        }
        const c = check.row;
        const key = `${normName(c.full_name)}|${c.date_of_birth}`;
        if (childNameDob.has(key)) {
          results.push({ row: i, name: c.full_name, status: "duplicate", kind: "child", family: guardianName, reason: "A child with this name and date of birth already exists" });
          continue;
        }
        const { data: child, error: childErr } = await adminClient.from("members").insert({
          member_type: "child",
          full_name: c.full_name,
          date_of_birth: c.date_of_birth,
          gender: c.gender,
          belt_rank: c.belt_rank,
          belt_stripes: c.belt_stripes,
          declared_belt: c.belt_rank,
          first_time_bjj: c.first_time_bjj,
          joined_at: c.joined_at,
          is_public: false,
          is_active: true,
          weight_kg: c.weight_kg,
          height_cm: c.height_cm,
          institution: c.institution,
          residence_area: c.residence_area,
          previous_academy: c.previous_academy,
          referral_source: c.referral_source,
          program_interest: c.program_interest,
          emergency_contact_name: c.emergency_contact_name,
          emergency_contact_phone: c.emergency_contact_phone,
          medical_notes: c.medical_notes,
          support_notes: c.support_notes,
        }).select("id").single();
        if (childErr || !child) {
          console.error("bulk-import-members child error:", childErr);
          results.push({ row: i, name: c.full_name, status: "error", kind: "child", family: guardianName, reason: "The child could not be saved" });
          continue;
        }
        const now = new Date().toISOString();
        const { error: linkErr } = await adminClient.from("guardian_relationships").insert({
          guardian_account_id: guardianId,
          member_id: child.id,
          relationship_type: "parent",
          is_primary: true,
          verification_status: "verified",
          verified_at: now,
          reviewed_by: user.id,
        });
        if (linkErr) {
          console.error("bulk-import-members guardian link error:", linkErr);
          await adminClient.from("members").delete().eq("id", child.id);
          results.push({ row: i, name: c.full_name, status: "error", kind: "child", family: guardianName, reason: "The child could not be linked to the guardian" });
          continue;
        }
        const consents = ["training", ...(acceptTerms ? ["terms", "training_waiver", "media"] : [])];
        await adminClient.from("consent_records").insert(consents.map((type) => ({
          member_id: child.id,
          granted_by_account_id: guardianId,
          consent_type: type,
          policy_version: type === "training" ? "2026-06-09" : termsVersion,
          verification_method: "admin_import",
        })));
        childNameDob.add(key);
        childrenCreated++;
        results.push({ row: i, name: c.full_name, status: "created", kind: "child", family: guardianName });
      }
    };

    for (let i = 0; i < rows.length; i++) {
      const raw = (rows[i] || {}) as Record<string, unknown>;
      const label = String(raw?.full_name || raw?.email || "").trim() || `Row ${i + 1}`;
      const hasChildren = families[i].children.length > 0;

      const check = validateRow(raw, mode, today);
      if (!check.ok) {
        results.push({ row: i, name: label, status: "error", kind: "account", reason: check.reason });
        await addChildren(i, null, label, "The guardian's row has a problem: " + check.reason);
        continue;
      }
      const r: CleanRow = check.row;
      const phoneDigits = phoneKey(r.phone);

      // A parent who already has an account: attach the children to it.
      if (r.email && hasChildren && emailToId.has(r.email)) {
        results.push({ row: i, name: r.full_name, status: "existing", kind: "account", reason: "Already had an account — children added to it" });
        await addChildren(i, emailToId.get(r.email)!, r.full_name);
        continue;
      }

      const nameDobKey = `${normName(r.full_name)}|${r.date_of_birth || ""}`;
      let dupReason = "";
      if (r.email && (emailSet.has(r.email) || seenEmail.has(r.email))) dupReason = "Email already registered";
      else if (phoneDigits && (phoneSet.has(phoneDigits) || seenPhone.has(phoneDigits))) dupReason = PHONE_ALREADY_REGISTERED;
      else if (r.date_of_birth && (nameDobSet.has(nameDobKey) || seenNameDob.has(nameDobKey))) dupReason = "Name + date of birth already registered";
      if (dupReason) {
        results.push({ row: i, name: r.full_name, status: "duplicate", kind: "account", reason: dupReason });
        await addChildren(i, null, r.full_name, `The guardian's row is a duplicate (${dupReason.toLowerCase()}) — add the children from Family`);
        continue;
      }

      const useEmail = r.email || placeholderEmail();
      // Kept so it can be returned to the admin once - without it nobody, including the
      // member, would ever know the password of the account we just created.
      const tempPassword = randomPassword();
      const { data: authData, error: createErr } = await adminClient.auth.admin.createUser({
        email: useEmail,
        password: tempPassword,
        email_confirm: true,
        // handle_new_user writes these (whitelisted there too); trg_create_self_member
        // copies them into the account's own members row in the same INSERT.
        user_metadata: {
          full_name: r.full_name,
          phone: r.phone,
          gender: r.gender,
          date_of_birth: r.date_of_birth,
          // The studio's form - handle_new_user whitelists and range-checks each one again.
          weight_kg: r.weight_kg,
          height_cm: r.height_cm,
          institution: r.institution,
          residence_area: r.residence_area,
          previous_academy: r.previous_academy,
          referral_source: r.referral_source,
          program_interest: r.program_interest,
          emergency_contact_name: r.emergency_contact_name,
          emergency_contact_phone: r.emergency_contact_phone,
          ...(r.medical_notes ? { medical_notes: r.medical_notes } : {}),
          ...(acceptTerms ? { terms_version: termsVersion } : {}),
        },
        // Service-role only, so a self-signup cannot forge it: lets handle_new_user admit
        // this account while Site Settings → Allow New Registrations is off.
        app_metadata: { provisioned_by: "admin" },
      });

      if (createErr || !authData?.user) {
        const msg = createErr?.message || "";
        if (/already|registered|exists/i.test(msg)) {
          results.push({ row: i, name: r.full_name, status: "duplicate", kind: "account", reason: "That email already has an account" });
        } else if (phoneDigits && await phoneTakenNow(phoneDigits)) {
          // Another account took this number after the check above: the unique index
          // (users_phone_unique) refused the profile, which Auth reports as a database error.
          results.push({ row: i, name: r.full_name, status: "duplicate", kind: "account", reason: PHONE_ALREADY_REGISTERED });
        } else {
          results.push({ row: i, name: r.full_name, status: "error", kind: "account", reason: msg || "Failed to create the account" });
        }
        await addChildren(i, null, r.full_name, "The guardian's account could not be made");
        continue;
      }

      const newId = authData.user.id;
      // Belt and the real start date are not signup fields, so they are set here - on
      // users (service_role is exempt from the belt guard) and on the self members row.
      const { error: userErr } = await adminClient
        .from("users")
        .update({ belt_rank: r.belt_rank, belt_stripes: r.belt_stripes, joined_at: r.joined_at })
        .eq("id", newId);
      const { error: memberErr } = userErr
        ? { error: null }
        : await adminClient
          .from("members")
          .update({ belt_rank: r.belt_rank, belt_stripes: r.belt_stripes, joined_at: r.joined_at })
          .eq("legacy_user_id", newId);

      if (userErr || memberErr) {
        console.error("bulk-import-members profile error:", newId, userErr || memberErr);
        // Never leave a login without its profile behind.
        const removed = await removeNewAccount(adminClient, newId, "bulk-import-members");
        await addChildren(i, null, r.full_name, "The guardian's account could not be made");
        results.push({
          row: i,
          name: r.full_name,
          status: "error",
          kind: "account",
          reason: removed
            ? "The profile could not be saved, so the account was not created. Try again."
            : "The profile could not be saved. Ask a developer to remove the half-created account.",
        });
        continue;
      }

      created++;
      results.push({
        row: i,
        name: r.full_name,
        status: "created",
        kind: "account",
        email: useEmail,
        temp_password: tempPassword,
        user_id: newId,
        phone: r.phone ?? undefined,
      });

      if (r.email) {
        seenEmail.add(r.email);
        emailToId.set(r.email, newId);
      }
      if (phoneDigits) seenPhone.add(phoneDigits);
      if (r.date_of_birth) seenNameDob.add(nameDobKey);
      await addChildren(i, newId, r.full_name);
    }

    const duplicates = results.filter((r) => r.status === "duplicate");
    const errors = results.filter((r) => r.status === "error");
    const accountsCreated = results.filter((r) => r.status === "created" && r.kind !== "child");
    const happenedAt = new Date().toISOString();

    if (mode === "single") {
      // Add Member: one row per member, the acting admin in user_id and the new member in entity_id.
      if (accountsCreated.length > 0) {
        await adminClient.from("activity_logs").insert(accountsCreated.map((a) => ({
          user_id: user.id,
          // The By column: written with the service role, so the database cannot see who acted.
          actor_id: user.id,
          action: "member_added",
          entity_type: "users",
          entity_id: a.user_id,
          details: {
            message: `Admin added ${a.name} as a new member (${a.email})`,
            member_user_id: a.user_id,
            happened_at: happenedAt,
          },
        })));
      }
    } else {
      await adminClient.from("activity_logs").insert({
        user_id: user.id,
        // The By column: written with the service role, so the database cannot see who acted.
        actor_id: user.id,
        action: "bulk_import_members",
        entity_type: "users",
        details: {
          message: `Admin imported ${created} accounts and ${childrenCreated} children (${duplicates.length} duplicates, ${errors.length} failed)`,
          total: rowCount,
          created,
          children_created: childrenCreated,
          duplicates: duplicates.length,
          errors: errors.length,
          created_user_ids: accountsCreated.map((a) => a.user_id),
          happened_at: happenedAt,
        },
      });
    }

    // `accounts` carries the temporary passwords. They are returned exactly once, to an
    // authenticated admin over HTTPS, and never stored - the same handover pattern as
    // create-managed-admin. Nothing else in the response repeats them.
    const accounts = accountsCreated.map(({ row, name, email, temp_password, phone }) => ({ row, name, email, temp_password, phone }));

    // Children have no login - they are listed with their guardian, without a password.
    const children = results
      .filter((r) => r.kind === "child" && r.status === "created")
      .map(({ name, family }) => ({ name, family }));
    const existingAccounts = results.filter((r) => r.status === "existing").map(({ row, name }) => ({ row, name }));
    return json({ created, children_created: childrenCreated, duplicates, errors, accounts, children, existing: existingAccounts });
  } catch (error) {
    console.error("bulk-import-members error:", error);
    return json({ error: "Internal server error" }, 500);
  }
}));
