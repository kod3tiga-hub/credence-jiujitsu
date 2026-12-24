import { useQuery, useQueryClient } from "@tanstack/react-query";
import { failureText, isOffline, OfflineError } from "@/lib/offline";
import { LOAD_SAFETY, PortalLoadFailed, PortalPageLoading } from "@/components/portal/PortalLoadState";
import { loadFailed } from "@/lib/recoveryHelp";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { useOwnHealth } from "@/hooks/usePortalProfile";
import { usePortalSettings, useSavePortalSettings } from "@/hooks/usePortalSettings";
import { pushStatusText, usePushNotifications } from "@/hooks/usePushNotifications";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  FIND_LABEL, notificationOn, popupMode, privacyOf, progressVisible, PRIVACY_LEVEL_LABEL, withProgressVisible,
  type NotificationCategory, type PopupMode, type PrivacyItem, type PrivacyLevel,
} from "@/services/portal/portalPrefs";
import { PageTitle, PButton, PortalSelect, SectionLabel, Switch, SECONDARY_BTN } from "@/components/portal/PortalUI";
import { ProfileCard } from "@/components/portal/ProfileLayout";
import { portalOverlays } from "@/components/portal/portalOverlays";

/**
 * Profile → Notifications and Profile → Privacy. Every switch is saved at once to the member's
 * own `users` row and enforced by the database: a switched-off notification is never sent, and
 * what privacy hides is left out of what other members' pages receive.
 */

const failed = (e?: unknown) => toast({ title: "Error", description: failureText(e, "Could not save the setting. Please try again."), variant: "destructive" });

function useSettingsState() {
  const settingsQ = usePortalSettings();
  const { data, isPending } = settingsQ;
  const save = useSavePortalSettings();
  const notif = data?.notification_prefs ?? {};
  const priv = data?.privacy_prefs ?? {};
  return {
    isPending,
    /** For `loadFailed()`: shown on defaults, a switch would save over every real setting. */
    queries: [settingsQ],
    notif,
    priv,
    setNotif: (key: NotificationCategory, on: boolean) => save({ notification_prefs: { ...notif, [key]: on } }).catch(failed),
    setPopup: (mode: PopupMode) =>
      save({ notification_prefs: { ...notif, popup_mode: mode } })
        .then(() => mode === "off" && toast({ title: "Pop-ups off. Updates still arrive in Notifications.", tone: "info" }))
        .catch(failed),
    setPriv: (patch: Record<string, unknown>) => save({ privacy_prefs: { ...priv, ...patch } }).catch(failed),
    setProgress: (on: boolean) => save({ privacy_prefs: withProgressVisible(priv, on) }).catch(failed),
  };
}

const POPUP_MODES: { value: PopupMode; phone: [string, string]; desktop: [string, string] }[] = [
  { value: "full", phone: ["Show in full", "The whole update opens over the screen."], desktop: ["Show in full", "The whole update opens over the screen."] },
  { value: "compact", phone: ["Small reminder", "A short banner says there is something new."], desktop: ["Small reminder", "A short note in the corner with a link to the update."] },
  { value: "off", phone: ["Don’t show", "No pop-up. Check the bell yourself."], desktop: ["Don’t pop up", "Updates wait in Notifications."] },
];

/** The phone design's groups. */
const PHONE_GROUPS: [string, [NotificationCategory, string, string][]][] = [
  ["Booking", [
    ["class_reminders", "Class reminders", "2 hours before a class you booked"],
    ["booking_confirmations", "Booking confirmations", "When a booking is made or cancelled"],
    ["booking_changes", "Booking changes", "When the academy changes your booking"],
  ]],
  ["Training", [
    ["training_reminders", "Training reminders", "A nudge when you haven’t trained this week"],
    ["streak_reminders", "Streak reminders", "Before a weekly streak ends"],
  ]],
  ["Academy", [
    ["special_events", "Special class announcements", "Seminars and special sessions"],
    ["schedule_changes", "Schedule changes", "When a class time or coach changes"],
    // Important announcements are always sent.
    ["news_events", "News & events", "Events, competitions and announcements from the academy"],
  ]],
  // Order updates are always sent; only the shop's news can be switched off.
  ["Shop", [
    ["shop_news", "Shop news", "New products, sales and items back in stock"],
  ]],
];

/** The desktop design's "Send me" list. */
const DESKTOP_ROWS: [NotificationCategory, string, string][] = [
  ["class_reminders", "Class reminders", "2 hours before each booked class"],
  ["booking_changes", "Booking changes", "When the academy changes your booking"],
  // A cancelled class is always sent: this switch covers new times and coaches only.
  ["schedule_changes", "Schedule changes", "When a class time or coach changes"],
  ["special_events", "Special events", "Takeovers, gradings and parties"],
  ["news_events", "News & events", "Events, competitions and announcements from the academy"],
  ["payments", "Payments", "Verification results and renewal reminders"],
  ["friends", "Friends", "Requests and friends booking your classes"],
  ["shop_news", "Shop news", "New products, sales and items back in stock"],
];

function Radio({ on }: { on: boolean }) {
  return (
    <span className="flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full border-2" style={{ borderColor: on ? "#8db097" : "#4d4d4d" }}>
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#8db097" : "transparent" }} />
    </span>
  );
}

/** The phone's "On · [toggle]" row control. */
function PhoneToggle({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onToggle} className="flex flex-none items-center gap-3 border-0 bg-transparent p-0">
      <span className="w-[30px] text-right text-[14px] font-bold" style={{ color: on ? "#8db097" : "#a6a6a6" }}>{on ? "On" : "Off"}</span>
      <span className="flex h-7 w-12 items-center rounded-full border p-0.5" style={{ background: on ? "#8db097" : "#262626", borderColor: on ? "#8db097" : "#4d4d4d", justifyContent: on ? "flex-end" : "flex-start" }}>
        <span className="h-[22px] w-[22px] rounded-full" style={{ background: on ? "#0a0a0a" : "#a6a6a6" }} />
      </span>
    </button>
  );
}

/**
 * "Push notifications" for this device (OneSignal). Hidden when push is not configured. Which
 * messages arrive still follows the category switches - the database drops a switched-off
 * notification before it is pushed. Shared by members and coaches.
 */
export function PushDeviceSetting({ desktop }: { desktop: boolean }) {
  const push = usePushNotifications();
  if (!push.status || push.status === "unconfigured") return null;
  const on = push.status === "on";
  const canToggle = push.status === "on" || push.status === "off";
  const label = "Push notifications";
  const text = pushStatusText(push.status);

  if (desktop)
    return (
      <ProfileCard title={label}>
        <div className="-mt-2 flex items-center gap-4">
          <span className="min-w-0 flex-1 text-[15px] text-portal-sub">{text}</span>
          <Switch on={on} label={label} disabled={!canToggle || push.busy} onToggle={() => push.setOn(!on)} />
        </div>
      </ProfileCard>
    );

  return (
    <div className="flex flex-col gap-2.5">
      <SectionLabel>This device</SectionLabel>
      <div className="flex min-h-16 items-center gap-3 border-y border-portal-line px-4 py-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[16px] font-semibold text-white">{label}</span>
          <span className="text-[14px] text-portal-sub">{text}</span>
        </span>
        {canToggle && <PhoneToggle on={on} label={label} onToggle={() => !push.busy && push.setOn(!on)} />}
      </div>
    </div>
  );
}

export function NotificationSettings({ desktop }: { desktop: boolean }) {
  const s = useSettingsState();
  if (loadFailed(s.queries))
    return <PortalLoadFailed title="Couldn't load your settings" safety={LOAD_SAFETY.settings} page="Notification settings" queries={s.queries} />;
  if (s.isPending) return <PortalPageLoading />;
  const mode = popupMode(s.notif);

  if (desktop)
    return (
      <>
        <PushDeviceSetting desktop />
        <ProfileCard title="Important updates">
          <span className="-mt-2 text-[15px] text-portal-sub">Schedule changes, booking changes and special events. They always stay in Notifications.</span>
          <div role="radiogroup" aria-label="Important update pop-up" className="flex flex-col gap-2.5">
            {POPUP_MODES.map((m) => {
              const on = mode === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => s.setPopup(m.value)}
                  className="flex items-center gap-3.5 rounded-xl border px-4 py-3.5 text-left text-white"
                  style={{ borderColor: on ? "rgba(141,176,151,.6)" : "#262626", background: on ? "rgba(141,176,151,.06)" : "transparent" }}
                >
                  <Radio on={on} />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[16px] font-semibold">{m.desktop[0]}</span>
                    <span className="text-[14px] text-portal-sub">{m.desktop[1]}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {mode !== "off" && (
            <PButton tier="secondary" onClick={() => portalOverlays.preview(mode)} className={cn(SECONDARY_BTN, "min-h-12 self-start px-5 text-[15px]")}>Preview pop-up</PButton>
          )}
        </ProfileCard>
        <ProfileCard title="Send me">
          <div className="flex flex-col">
            {DESKTOP_ROWS.map(([key, label, sub], i) => {
              const on = notificationOn(s.notif, key);
              return (
                <div key={key} className="flex items-center gap-4 py-3.5" style={{ borderTop: `1px solid ${i ? "#262626" : "#262626"}` }}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-semibold">{label}</span>
                    <span className="text-[14px] text-portal-sub">{sub}</span>
                  </span>
                  <Switch on={on} label={label} onToggle={() => s.setNotif(key, !on)} />
                </div>
              );
            })}
          </div>
        </ProfileCard>
      </>
    );

  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="flex flex-col gap-1.5">
        <PageTitle desktop={false}>Notification Settings</PageTitle>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Choose which messages the app sends you.</p>
      </div>
      <PushDeviceSetting desktop={false} />
      <div className="flex flex-col gap-2.5">
        <SectionLabel>Important update pop-up</SectionLabel>
        <div role="radiogroup" aria-label="Important update pop-up" className="flex flex-col border-t border-portal-line">
          {POPUP_MODES.map((m) => {
            const on = mode === m.value;
            return (
              <button key={m.value} type="button" role="radio" aria-checked={on} onClick={() => s.setPopup(m.value)} className="flex min-h-16 items-center gap-3 border-0 border-b border-portal-line bg-transparent px-4 py-3 text-left">
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[16px] font-semibold text-white">{m.phone[0]}</span>
                  <span className="text-[14px] text-portal-sub">{m.phone[1]}</span>
                </span>
                <Radio on={on} />
              </button>
            );
          })}
        </div>
        <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">Schedule changes, booking changes and special events. They always stay in Notifications.</p>
        {mode !== "off" && (
          <PButton tier="secondary" onClick={() => portalOverlays.preview(mode)} className="min-h-12 self-start whitespace-nowrap rounded-xl border border-portal-edge bg-transparent px-4 text-[16px] font-bold text-white">Preview</PButton>
        )}
      </div>
      {PHONE_GROUPS.map(([group, rows]) => (
        <div key={group} className="flex flex-col gap-2.5">
          <SectionLabel>{group}</SectionLabel>
          <div className="flex flex-col border-t border-portal-line">
            {rows.map(([key, label, sub]) => {
              const on = notificationOn(s.notif, key);
              return (
                <div key={key} className="flex min-h-16 items-center gap-3 border-b border-portal-line px-4 py-3">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[16px] font-semibold text-white">{label}</span>
                    <span className="text-[14px] text-portal-sub">{sub}</span>
                  </span>
                  <PhoneToggle on={on} label={label} onToggle={() => s.setNotif(key, !on)} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

const PRIVACY_ROWS: [PrivacyItem, string][] = [
  ["photo", "Profile photo"],
  ["belt", "Belt & stripes"],
  ["stats", "Training stats"],
  ["history", "Training history"],
  ["achievements", "Achievements"],
];

function PhoneSelect<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <PortalSelect
      ariaLabel={label}
      value={value}
      onChange={(v) => onChange(v as T)}
      phone
      options={options.map(([v, l]) => ({ value: v, label: l }))}
      className="min-h-12 w-[148px] flex-none rounded-xl border border-portal-edge bg-portal-card py-2 pl-3.5 pr-3 text-[16px] text-white outline-none"
    />
  );
}

/**
 * Photos & video (Membership T&C media consent): on by default - training means consent - and the
 * member can opt out here at any time; staff and coaches then see "No photos". Stored as
 * `consent_records` type `media` (`set_media_consent`).
 */
function useMediaConsent() {
  const { user } = useAuthContext();
  const { data: self } = useOwnHealth();
  const queryClient = useQueryClient();
  const key = ["member-agreements", user?.id] as const;
  const { data: agreements, isPending } = useQuery({
    queryKey: key,
    enabled: !!user?.id,
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("member_agreements");
      if (error) throw error;
      return (data ?? []) as { consent_type: string; withdrawn_at: string | null }[];
    },
  });
  const media = agreements?.find((a) => a.consent_type === "media");
  const allowed = !media?.withdrawn_at;
  const set = async (allow: boolean) => {
    if (!self?.id) return failed();
    if (isOffline()) return failed(new OfflineError("change"));
    const { error } = await supabase.rpc("set_media_consent", { p_member_id: self.id, p_allow: allow });
    if (error) return failed();
    await queryClient.invalidateQueries({ queryKey: key });
    toast({ title: allow ? "Photos and video allowed." : "Got it — you won’t be photographed or filmed.", tone: allow ? undefined : "info" });
  };
  return { allowed, set, ready: !isPending && !!self?.id };
}

const MEDIA_LABEL = "Photos and video";
const MEDIA_SUB = "The academy may feature you in photos or video, including news on our website and social media. Switch off and staff and coaches see you must not be filmed.";

export function PrivacySettings({ desktop }: { desktop: boolean }) {
  const media = useMediaConsent();
  const s = useSettingsState();
  if (loadFailed(s.queries))
    return <PortalLoadFailed title="Couldn't load your settings" safety={LOAD_SAFETY.settings} page="Privacy settings" queries={s.queries} />;
  if (s.isPending) return <PortalPageLoading />;
  const p = privacyOf(s.priv);

  if (desktop) {
    const rows: [string, string, boolean, (on: boolean) => void][] = [
      ["Show my progress to friends", "Friends see your belt, classes per month and what you train", progressVisible(s.priv), s.setProgress],
      ["Show me in class lists", "Other members see your name on classes you book", p.lists, (on) => s.setPriv({ lists: on })],
      ["Allow friend requests", "Members you train with can send you a request", p.requests, (on) => s.setPriv({ requests: on })],
      ...(media.ready ? [[MEDIA_LABEL, MEDIA_SUB, media.allowed, (on: boolean) => void media.set(on)] as [string, string, boolean, (on: boolean) => void]] : []),
    ];
    return (
      <ProfileCard title="Privacy">
        <div className="flex flex-col">
          {rows.map(([label, sub, on, set]) => (
            <div key={label} className="flex items-center gap-4 border-t border-portal-line py-3.5">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[16px] font-semibold">{label}</span>
                <span className="text-[14px] text-portal-sub">{sub}</span>
              </span>
              <Switch on={on} label={label} onToggle={() => set(!on)} />
            </div>
          ))}
        </div>
      </ProfileCard>
    );
  }

  const levels: [PrivacyLevel, string][] = (Object.keys(PRIVACY_LEVEL_LABEL) as PrivacyLevel[]).map((k) => [k, PRIVACY_LEVEL_LABEL[k]]);
  return (
    <div className="flex flex-col gap-5 animate-portal-in">
      <div className="flex flex-col gap-1.5">
        <PageTitle desktop={false}>Privacy</PageTitle>
        <p className="m-0 text-[16px] leading-[1.5] text-portal-sub">Decide which parts of your training your friends can see.</p>
      </div>
      <div className="flex flex-col gap-2.5">
        <SectionLabel>Profile visibility</SectionLabel>
        <div className="flex flex-col border-t border-portal-line">
          {PRIVACY_ROWS.map(([key, label]) => (
            <div key={key} className="flex min-h-[72px] items-center gap-3 border-b border-portal-line px-4 py-3">
              <span className="min-w-0 flex-1 text-[16px] font-semibold text-white">{label}</span>
              <PhoneSelect label={label} value={p[key]} options={levels} onChange={(v) => s.setPriv({ [key]: v })} />
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2.5">
        <SectionLabel>Friends</SectionLabel>
        <div className="flex flex-col border-t border-portal-line">
          <div className="flex min-h-[72px] items-center gap-3 border-b border-portal-line px-4 py-3">
            <span className="min-w-0 flex-1 text-[16px] font-semibold text-white">Who can find me</span>
            <PhoneSelect label="Who can find me" value={p.find} options={[["members", FIND_LABEL.members], ["none", FIND_LABEL.none]]} onChange={(v) => s.setPriv({ find: v })} />
          </div>
        </div>
      </div>
      {media.ready && (
        <div className="flex flex-col gap-2.5">
          <SectionLabel>Photos and video</SectionLabel>
          <div className="flex min-h-[72px] items-center gap-3 border-y border-portal-line px-4 py-3">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[16px] font-semibold text-white">{MEDIA_LABEL}</span>
              <span className="text-[14px] leading-[1.5] text-portal-sub">{MEDIA_SUB}</span>
            </span>
            <Switch on={media.allowed} label={MEDIA_LABEL} onToggle={() => void media.set(!media.allowed)} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Profile → Take the tour (both layouts): the shell goes Home and runs it. */
export const replayTour = () => portalOverlays.requestTour();
