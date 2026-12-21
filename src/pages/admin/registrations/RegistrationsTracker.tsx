import { StatusChip } from "@/components/shared/StatusChip";
import { bookingStatusTone } from "@/lib/bookingStatus";
import { paymentStatusMeta } from "@/lib/paymentStatus";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AdminLoadFailed, AdminSlowLine } from "@/components/admin/AdminLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Search, ChevronRight, X } from "lucide-react";
import { StatBar } from "@/components/admin/StatBar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatIDR, todayJakartaYmd } from "@/lib/format";
import { FORM_INPUT_CLS, FORM_SELECT_TRIGGER_CLS } from "@/lib/formStyles";
import { cn } from "@/lib/utils";
import { isVisitPass } from "@/lib/membershipStatus";
import { RECORD_ROW_CLS, RecordLink, RecordRowLink, useRecordPathResolver } from "@/components/admin/RecordLink";

/** A Full History row that opens its record: the house row link, a step darker on its muted card. */
const ROW_LINK_CLS = cn(RECORD_ROW_CLS, "hover:bg-muted/50");

const NO_MEMBERSHIPS: any[] = [];

export default function RegistrationsTracker() {
  const resolveRecord = useRecordPathResolver();
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [memberDetail, setMemberDetail] = useState<{ memberships: any[]; payments: any[]; bookings: any[] } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const normalizeDigits = (value?: string | null) => (value || "").replace(/\D/g, "");

  const fetchMemberships = async (): Promise<any[]> => {
    const { data, error } = await supabase
      .from("user_memberships")
      .select("*, user:users!user_memberships_user_id_fkey(full_name, email, phone), plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type, target_audience, price)")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data as any[]) || [];
  };

  const membershipsQuery = useQuery({
    queryKey: ["admin", "registrations"],
    queryFn: fetchMemberships,
    staleTime: 60_000,
  });
  // `isPending`: offline a first load is paused, not fetching, and must still read as loading.
  const { data: memberships = NO_MEMBERSHIPS, isPending: loading } = membershipsQuery;

  const fetchMemberDetail = async (userId: string) => {
    setDetailLoading(true);
    const [memRes, payRes, bookRes] = await Promise.all([
      supabase.from("user_memberships").select("*, plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type)").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("payment_history").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase.from("bookings").select("*, class:classes!bookings_class_id_fkey(name)").eq("user_id", userId).order("booking_date", { ascending: false }).limit(20),
    ]);
    setMemberDetail({
      memberships: (memRes.data as any[]) || [],
      payments: (payRes.data as any[]) || [],
      bookings: (bookRes.data as any[]) || [],
    });
    setDetailLoading(false);
  };

  const now = new Date();
  const todayStr = todayJakartaYmd();
  const monthStart = `${todayStr.slice(0, 7)}-01`;

  // Unique users
  const uniqueUserIds = new Set(memberships.map(m => m.user_id));
  const activeMemberships = memberships.filter(m => m.status === "active" && m.end_date >= todayStr);
  const expiredMemberships = memberships.filter(m => m.status === "expired" || (m.status === "active" && m.end_date < todayStr));
  const newThisMonth = memberships.filter(m => m.created_at >= monthStart);
  const dailyToday = memberships.filter(m => isVisitPass(m.plan) && m.status === "active" && m.start_date === todayStr);

  const filtered = memberships.filter(m => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = normalizeDigits(searchQuery);
    const name = m.user?.full_name || "";
    const email = m.user?.email || "";
    const phone = m.user?.phone || "";
    const matchSearch =
      name.toLowerCase().includes(q) ||
      email.toLowerCase().includes(q) ||
      phone.toLowerCase().includes(q) ||
      (qDigits.length > 0 && normalizeDigits(phone).includes(qDigits));
    const matchStatus = filterStatus === "all" || m.status === filterStatus;
    const matchType = filterType === "all" || (filterType === "daily_pass" ? isVisitPass(m.plan) : !isVisitPass(m.plan));
    return matchSearch && matchStatus && matchType;
  });

  const statusBadge = (status: string, endDate: string) => {
    const isExpired = status === "expired" || (status === "active" && endDate < todayStr);
    if (isExpired) return <StatusChip tone="error">Expired</StatusChip>;
    if (status === "active") return <StatusChip tone="success">Active</StatusChip>;
    return <StatusChip tone="warning" className="capitalize">{status}</StatusChip>;
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="REGISTRATION TRACKER"
        subtitle="Track all member registrations and membership history"
      />

      {/* A failed read is the recovery box, never zero counts and an empty table. */}
      {loadFailed(membershipsQuery) ? (
        <AdminLoadFailed title="Couldn't load the registrations" queries={[membershipsQuery]} />
      ) : (<>
      <StatBar stats={[
        { label: "TOTAL MEMBERS", value: uniqueUserIds.size },
        { label: "NEW THIS MONTH", value: newThisMonth.length },
        { label: "ACTIVE NOW", value: activeMemberships.length, tone: "success" },
        { label: "EXPIRED", value: expiredMemberships.length, tone: "error" },
        { label: "DAILY PASS TODAY", value: dailyToday.length },
      ]} />

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 bg-muted/30 p-4 rounded-xl">
        <div>
          <Label>Search</Label>
          <div className="relative mt-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
            <Input placeholder="Search by name, email, or phone..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className={cn(FORM_INPUT_CLS, "pl-10")} />
          </div>
        </div>
        <div>
          <Label>Status</Label>
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="expired">Expired</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Package Type</Label>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className={cn(FORM_SELECT_TRIGGER_CLS, "mt-2")}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="monthly">Monthly</SelectItem>
              <SelectItem value="daily_pass">Visit Pass</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-16 bg-muted/30 rounded animate-pulse" />)}
          <AdminSlowLine />
        </div>
      ) : (
        <div className="bg-muted/30 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead className="bg-muted/50 sticky top-0 z-10">
                <tr className="border-b border-accent/20">
                  <th className="text-left p-3 font-black text-xs">Member</th>
                  <th className="text-left p-3 font-black text-xs">Package</th>
                  <th className="text-left p-3 font-black text-xs">Type</th>
                  <th className="text-left p-3 font-black text-xs">Status</th>
                  <th className="text-left p-3 font-black text-xs">Start Date</th>
                  <th className="text-left p-3 font-black text-xs">End Date</th>
                  <th className="text-right p-3 font-black text-xs">Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(m => (
                  <tr key={m.id} className="border-b border-accent/10 cursor-pointer hover:bg-accent/5" onClick={() => { setSelectedMember(m); fetchMemberDetail(m.user_id); }}>
                    <td className="p-3 text-sm">
                      <div>
                        <p className="font-semibold">{m.user?.full_name ? <RecordLink to={{ type: "member", id: m.user_id }}>{m.user.full_name}</RecordLink> : "—"}</p>
                        <p className="text-xs text-muted-foreground">{m.user?.email}</p>
                        {m.user?.phone && <p className="text-xs text-muted-foreground">{m.user.phone}</p>}
                      </div>
                    </td>
                    <td className="p-3 text-sm">{m.plan?.name || "—"}</td>
                    <td className="p-3 text-sm"><span className="text-xs px-2 py-1 rounded bg-accent/10 text-accent">{isVisitPass(m.plan) ? "Visit Pass" : "Monthly"}</span></td>
                    <td className="p-3 text-sm">{statusBadge(m.status, m.end_date)}</td>
                    <td className="p-3 text-sm">{new Date(m.start_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
                    <td className="p-3 text-sm">{new Date(m.end_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td>
                    <td className="p-3 text-sm text-right"><ChevronRight className="w-4 h-4 text-muted-foreground" /></td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr><td colSpan={7} className="text-center py-12 text-muted-foreground">No registrations found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </>)}

      <Dialog open={!!selectedMember} onOpenChange={(open) => { if (!open) { setSelectedMember(null); setMemberDetail(null); } }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {selectedMember?.user?.full_name
                ? <RecordLink to={{ type: "member", id: selectedMember.user_id }}>{selectedMember.user.full_name}</RecordLink>
                : "Member"} — Full History
            </DialogTitle>
          </DialogHeader>
          {detailLoading ? (
            <div className="py-8 text-center text-muted-foreground">Loading...</div>
          ) : memberDetail && (
            <div className="space-y-6">
              <div>
                <h3 className="font-bold text-lg mb-3">Membership History</h3>
                {memberDetail.memberships.length === 0 ? <p className="text-sm text-muted-foreground">No memberships</p> : (
                  <div className="space-y-2">
                    {memberDetail.memberships.map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-3 bg-muted/30 rounded-xl">
                        <div>
                          <p className="font-semibold text-sm">{m.plan?.name || "—"}</p>
                          <p className="text-xs text-muted-foreground">{m.start_date} → {m.end_date}</p>
                        </div>
                        {statusBadge(m.status, m.end_date)}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-bold text-lg mb-3">Payment History</h3>
                {memberDetail.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments</p> : (
                  <div className="space-y-2">
                    {memberDetail.payments.map((p: any) => (
                      // The whole row opens its invoice on Payments.
                      <div key={p.id} className={cn("flex items-center justify-between p-3 bg-muted/30 rounded-xl", resolveRecord({ type: "invoice", id: p.invoice_id }) && ROW_LINK_CLS)}>
                        <div>
                          <p className="font-semibold text-sm text-accent"><RecordRowLink to={{ type: "invoice", id: p.invoice_id }}>{formatIDR(p.amount)}</RecordRowLink></p>
                          <p className="text-xs text-muted-foreground">{p.payment_method?.replace("_", " ")} • {new Date(p.paid_at || p.created_at).toLocaleDateString()}</p>
                        </div>
                        <StatusChip tone={paymentStatusMeta(p.status).tone}>{paymentStatusMeta(p.status).label}</StatusChip>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-bold text-lg mb-3">Class Bookings (Last 20)</h3>
                {memberDetail.bookings.length === 0 ? <p className="text-sm text-muted-foreground">No bookings</p> : (
                  <div className="space-y-2">
                    {memberDetail.bookings.map((b: any) => {
                      // The whole row opens that session on Bookings.
                      const session = { type: "session" as const, date: b.booking_date, scheduleId: b.schedule_id, classId: b.class_id };
                      return (
                      <div key={b.id} className={cn("flex items-center justify-between p-3 bg-muted/30 rounded-xl", resolveRecord(session) && ROW_LINK_CLS)}>
                        <div>
                          <p className="font-semibold text-sm"><RecordRowLink to={session}>{b.class?.name || "Class"}</RecordRowLink></p>
                          <p className="text-xs text-muted-foreground">{new Date(b.booking_date).toLocaleDateString()}</p>
                        </div>
                        <StatusChip tone={bookingStatusTone(b.status)} className="capitalize">{b.status}</StatusChip>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
