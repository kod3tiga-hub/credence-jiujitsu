import { askMemberDirectoryKey, fetchAskMemberDirectory } from "@/components/admin/ask/askMemberDirectory";

/**
 * The people the Member filter searches, and a card on one person is checked against: Ask's
 * member directory without packages - members and child members, never staff or coaches.
 */
export const memberDirectoryQuery = {
  queryKey: askMemberDirectoryKey(false),
  queryFn: () => fetchAskMemberDirectory(false),
  staleTime: 5 * 60_000,
};
