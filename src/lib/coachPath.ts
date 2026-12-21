type CoachPathInput = {
  id?: string | null;
  slug?: string | null;
  full_name?: string | null;
  name?: string | null;
};

export function toCoachSlug(value: string | null | undefined): string {
  return (value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getCoachPathSegment(coach: CoachPathInput): string {
  const fullNameCandidate = toCoachSlug(coach.full_name);
  if (fullNameCandidate) return fullNameCandidate;

  const slugCandidate = toCoachSlug(coach.slug);
  if (slugCandidate) return slugCandidate;

  const nameCandidate = toCoachSlug(coach.name);
  if (nameCandidate) return nameCandidate;

  return coach.id || "";
}
