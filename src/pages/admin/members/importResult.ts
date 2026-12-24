/** What bulk-import-members answers (Add Member, Import Legacy Members, the studio sheet). */
export type ImportResult = {
  created: number;
  /** Child members created under a guardian account (studio sheet). */
  children_created?: number;
  duplicates: { row: number; name: string; reason?: string; kind?: "account" | "child"; family?: string }[];
  errors: { row: number; name: string; reason?: string; kind?: "account" | "child"; family?: string }[];
  /**
   * Credentials of the accounts just created. The server returns each temporary
   * password exactly once and never stores it, so this screen is the only chance the
   * admin has to hand it over.
   */
  accounts?: { row: number; name: string; email?: string; temp_password?: string; phone?: string }[];
  /** Children created (no login of their own), with their guardian's name. */
  children?: { name: string; family?: string }[];
  /** Parents who already had an account - their children were attached to it. */
  existing?: { row: number; name: string }[];
};
