/**
 * Where a signed-in account belongs: staff (admin or moderator) in the admin panel, a coach
 * in the Coach portal - a coach is not a member - and everyone else on the member Dashboard.
 */
export function homePathFor(roles: { isAdmin: boolean; isModerator: boolean; isCoach: boolean }): string {
  if (roles.isAdmin || roles.isModerator) return "/admin";
  if (roles.isCoach) return "/user/coach";
  return "/dashboard";
}
