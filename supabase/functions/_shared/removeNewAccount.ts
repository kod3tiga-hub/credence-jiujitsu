/**
 * `auth.admin.createUser` fires two database triggers before it returns: handle_new_user
 * writes the `users` row, and trg_create_self_member writes the account's own `members`
 * row. Deleting the auth user cascades to `users`, but `members.account_id` and
 * `members.legacy_user_id` are ON DELETE SET NULL - so a plain `deleteUser` leaves that
 * members row behind with no owner, where it reads as a child member without a guardian.
 *
 * Call this when a later step of creating an account fails (Add Member, Add Coach):
 * it removes the self-member row first, then the login.
 */

import type { AdminClient } from "./requireAdmin.ts";

export async function removeNewAccount(adminClient: AdminClient, userId: string, context: string): Promise<boolean> {
  const { error: memberError } = await adminClient
    .from("members")
    .delete()
    .or(`legacy_user_id.eq.${userId},account_id.eq.${userId}`);
  if (memberError) console.error(`${context} rollback: members row not removed`, userId, memberError);

  const { error: authError } = await adminClient.auth.admin.deleteUser(userId);
  if (authError) {
    console.error(`${context} rollback error (orphan login!):`, userId, authError);
    return false;
  }
  return true;
}
