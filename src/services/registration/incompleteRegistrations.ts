import { supabase } from "@/integrations/supabase/client";
import { parseSignupFor, type SignupFor } from "@/lib/familyPolicy";
import { fetchNonMemberAccountIds } from "@/lib/staffAccounts";
import { fetchByIdChunks } from "@/lib/supabasePaging";

/**
 * Accounts that started the sign-up and have not finished it (RPC `incomplete_registrations`, staff
 * only). They cannot book - they have no membership - and are kept out of the member roster by
 * default and out of the report counts ("new members", "signed up, not booked"); Members →
 * Registration incomplete lists them with where they stopped.
 */
export interface IncompleteRegistration {
  userId: string;
  signupFor: SignupFor | null;
  createdAt: string;
}

/** The RPC's rows; throws when they cannot be read. */
async function readIncompleteRegistrations(): Promise<Map<string, IncompleteRegistration>> {
  const { data, error } = await (supabase as any).rpc("incomplete_registrations");
  if (error) throw error;
  const rows = (data ?? []) as { user_id: string; signup_for: string | null; created_at: string }[];
  return new Map(rows.map((r) => [r.user_id, { userId: r.user_id, signupFor: parseSignupFor(r.signup_for), createdAt: r.created_at }]));
}

export async function fetchIncompleteRegistrations(): Promise<Map<string, IncompleteRegistration>> {
  try {
    return await readIncompleteRegistrations();
  } catch (error) {
    // RPC unavailable, or not staff: nobody is hidden (never hide real members on an error).
    console.error("Could not read incomplete registrations:", error);
    return new Map();
  }
}

/**
 * The unfinished sign-ups Members List shows under **Registration incomplete**: a staff or coach
 * account is never listed as a member (`fetchNonMemberAccountIds`), not even half signed up.
 * The page marks its rows with it and Ask counts it, so both give the same number.
 */
export function listedIncompleteRegistrations(
  incomplete: ReadonlyMap<string, IncompleteRegistration>,
  nonMemberIds: ReadonlySet<string>,
): Map<string, IncompleteRegistration> {
  return new Map([...incomplete].filter(([userId]) => !nonMemberIds.has(userId)));
}

/** Ask's count of **Unfinished registrations**, by the page's rule. */
export const INCOMPLETE_REGISTRATIONS_COUNT_KEY = ["admin", "incomplete-registrations-count"] as const;

export async function countIncompleteRegistrations(): Promise<number> {
  // An unreadable list fails the count (Ask shows "-"), never a confident 0.
  const [incomplete, nonMemberIds] = await Promise.all([readIncompleteRegistrations(), fetchNonMemberAccountIds()]);
  return listedIncompleteRegistrations(incomplete, nonMemberIds).size;
}

/** One unfinished sign-up with the person's name, for a dashboard list card. */
export interface IncompleteRegistrationRow {
  userId: string;
  name: string;
  email: string | null;
  signupFor: SignupFor | null;
  createdAt: string;
}

export const INCOMPLETE_REGISTRATION_ROWS_KEY = ["admin", "incomplete-registration-rows"] as const;

/**
 * The sign-ups Members → Registration incomplete lists (`listedIncompleteRegistrations`, staff and
 * coaches left out), newest first, with each account's name. Throws when they cannot be read.
 */
export async function fetchIncompleteRegistrationRows(): Promise<IncompleteRegistrationRow[]> {
  const [incomplete, nonMemberIds] = await Promise.all([readIncompleteRegistrations(), fetchNonMemberAccountIds()]);
  const listed = [...listedIncompleteRegistrations(incomplete, nonMemberIds).values()];
  if (listed.length === 0) return [];
  const users = await fetchByIdChunks(listed.map((r) => r.userId), (chunk) =>
    supabase.from("users").select("id, full_name, email").in("id", chunk).order("id"),
  );
  const people = new Map((users as { id: string; full_name: string | null; email: string | null }[]).map((u) => [u.id, u]));
  return listed
    .map((r) => ({ ...r, name: people.get(r.userId)?.full_name || people.get(r.userId)?.email || "Unknown", email: people.get(r.userId)?.email ?? null }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
