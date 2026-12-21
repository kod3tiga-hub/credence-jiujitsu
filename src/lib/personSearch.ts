/**
 * The matching rule of `MemberSearchPicker` (the admin "find a member" box): a person matches
 * when the typed text is part of their name or email (ignoring case), or - when it holds digits -
 * part of their phone number with spaces, dashes and the `+62` / leading `0` difference ignored.
 */

export interface SearchablePerson {
  name: string;
  email?: string | null;
  phone?: string | null;
}

/** The national part of a phone number: digits only, without a leading `62` or `0`. */
function phoneCore(digits: string): string {
  if (digits.startsWith("62")) return digits.slice(2);
  if (digits.startsWith("0")) return digits.slice(1);
  return digits;
}

export function personMatches(person: SearchablePerson, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  if (person.name.toLowerCase().includes(q)) return true;
  if ((person.email ?? "").toLowerCase().includes(q)) return true;

  const queryDigits = q.replace(/\D/g, "");
  // Only a query that is a phone number (digits and separators) is compared with the phone.
  if (!queryDigits || /[^\d\s+()-]/.test(q)) return false;
  const phoneDigits = (person.phone ?? "").replace(/\D/g, "");
  if (!phoneDigits) return false;
  if (phoneDigits.includes(queryDigits)) return true;
  const queryCore = phoneCore(queryDigits);
  return queryCore !== "" && phoneCore(phoneDigits).includes(queryCore);
}

/** Everyone in `people` who matches `query`, in their given order; nobody for an empty query. */
export function searchPeople<T extends SearchablePerson>(people: readonly T[], query: string): T[] {
  if (!query.trim()) return [];
  return people.filter((p) => personMatches(p, query));
}
