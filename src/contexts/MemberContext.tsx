import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useAuthContext } from "@/contexts/AuthContext";
import { useManagedMembers, type ManagedMember } from "@/hooks/useManagedMembers";

// Active-member state for the user portal. The switcher writes activeMemberId; the portal's
// reads (booking, schedule, profile) consume activeMember. Falls back gracefully when the
// account has no member rows (e.g. staff/admin viewing the portal) - activeMember is simply
// null and the UI shows the auth profile.

interface MemberContextValue {
  members: ManagedMember[];
  activeMemberId: string | null;
  activeMember: ManagedMember | null;
  setActiveMemberId: (id: string) => void;
  isLoading: boolean;
  canSwitch: boolean;
}

const MemberContext = createContext<MemberContextValue | undefined>(undefined);

export function MemberProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuthContext();
  const { data: members = [], isLoading } = useManagedMembers();
  const [activeMemberId, setActiveMemberIdState] = useState<string | null>(null);

  const storageKey = user?.id ? `activeMember:${user.id}` : null;

  // Resolve the active member whenever the managed set changes: keep a valid
  // stored choice, otherwise default to the self-member.
  useEffect(() => {
    if (!members.length) {
      setActiveMemberIdState(null);
      return;
    }
    const stored = storageKey ? localStorage.getItem(storageKey) : null;
    if (stored && members.some((m) => m.id === stored)) {
      setActiveMemberIdState(stored);
      return;
    }
    const fallback = members.find((m) => m.relation === "self") || members[0];
    setActiveMemberIdState(fallback.id);
  }, [members, storageKey]);

  const setActiveMemberId = (id: string) => {
    setActiveMemberIdState(id);
    if (storageKey) localStorage.setItem(storageKey, id);
  };

  const value = useMemo<MemberContextValue>(() => {
    const activeMember = members.find((m) => m.id === activeMemberId) || null;
    return {
      members,
      activeMemberId,
      activeMember,
      setActiveMemberId,
      isLoading,
      canSwitch: members.length > 1,
    };
  }, [members, activeMemberId, isLoading]);

  return <MemberContext.Provider value={value}>{children}</MemberContext.Provider>;
}

export function useMemberContext() {
  const ctx = useContext(MemberContext);
  if (!ctx) throw new Error("useMemberContext must be used within MemberProvider");
  return ctx;
}
