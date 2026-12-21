import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toCoachSlug } from "@/lib/coachPath";
import { withOpenSessionClass } from "@/lib/specialClasses";

type Classes = Database['public']['Tables']['classes']['Row'];
type Coaches = Database['public']['Tables']['coaches']['Row'];
type Testimonials = Database['public']['Tables']['testimonials']['Row'];
type FAQs = Database['public']['Tables']['faqs']['Row'];
type Gallery = Database['public']['Tables']['gallery']['Row'];
type PageContent = Database['public']['Tables']['page_content']['Row'];
type SiteSettings = Database['public']['Tables']['site_settings']['Row'];
type MembershipPlans = Database['public']['Tables']['membership_plans']['Row'];

type UseClassesOptions = {
  enabled?: boolean;
  staleTime?: number;
};

// Every query key below is also in `PERSISTED_PUBLIC_KEYS` (App.tsx), so its data is rehydrated
// from localStorage for up to 24h on the next visit. A finite staleTime keeps that instant first
// paint and then revalidates once in the background; with Infinity a CMS edit would stay invisible
// to returning visitors for a day. Do not set it to Infinity for a persisted key.
const PUBLIC_CONTENT_STALE_TIME = 5 * 60 * 1000;

/** Every active class in display order: `useClasses()`'s query, also read outside React (Ask's report download). */
export async function fetchActiveClasses(): Promise<Classes[]> {
  const { data, error } = await supabase.from('classes').select('*').eq('is_active', true).order('order');
  if (error) throw error;
  return data || [];
}

export function useClasses(options?: UseClassesOptions) {
  return useQuery({
    queryKey: ['classes'],
    queryFn: fetchActiveClasses,
    enabled: options?.enabled ?? true,
    staleTime: options?.staleTime ?? PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

const COACH_PUBLIC_COLUMNS = 'id, full_name, name, slug, title, photo_url, profile_image, hero_image_url, belt_rank, bio, full_bio, "order", specializations, certifications, credentials, achievements, teaching_philosophy, experience_years, since_year, social_handle, social_url, lineage_chain, metrics_years_teaching, metrics_competition_medals, metrics_promoted_students, photo_focus_x, photo_focus_y, hero_zoom, cta_focus_x, cta_focus_y, cta_zoom, is_active, created_at, updated_at';

export function useFeaturedCoaches(limit = 2) {
  return useQuery({
    queryKey: ['coaches', 'featured', limit],
    queryFn: async (): Promise<Coaches[]> => {
      const { data, error } = await supabase
        .from('coaches')
        .select(COACH_PUBLIC_COLUMNS)
        .eq('is_active', true)
        .order('order')
        .limit(limit);

      if (error) throw error;
      return (data as any) || [];
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

export function useCoaches() {
  return useQuery({
    queryKey: ['coaches'],
    queryFn: async (): Promise<Coaches[]> => {
      const { data, error } = await supabase
        .from('coaches')
        .select(COACH_PUBLIC_COLUMNS)
        .eq('is_active', true)
        .order('order');

      if (error) throw error;
      return (data as any) || [];
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

// Fetch single coach by id (public surface - excludes email/phone PII)
export function useCoach(identifier: string) {
  return useQuery({
    queryKey: ['coach', identifier],
    queryFn: async (): Promise<Coaches | null> => {
      const { data, error } = await supabase
        .from('coaches')
        .select(COACH_PUBLIC_COLUMNS)
        .eq('is_active', true)
        .order('order');
      
      if (error) throw error;

      const key = decodeURIComponent(identifier || "").trim();
      if (!key) return null;

      const normalizedKey = toCoachSlug(key);
      const coaches = data || [];

      return (
        ((coaches as any[]).find((coach) => {
          const byId = coach.id === key;
          const bySlug = toCoachSlug(coach.slug) === normalizedKey;
          const byFullName = toCoachSlug(coach.full_name) === normalizedKey;
          const byName = toCoachSlug(coach.name) === normalizedKey;
          return byId || bySlug || byFullName || byName;
        }) as Coaches | undefined) || null
      );
    },
    enabled: !!identifier,
  });
}

export function useClassSchedule() {
  return useQuery({
    queryKey: ['schedule'],
    queryFn: async (): Promise<any[]> => {
      const { data, error } = await supabase
        .from('class_schedule')
        .select(`
          *,
          class:classes(*),
          coach:coaches(full_name, photo_url, belt_rank)
        `)
        .eq('is_active', true)
        .eq('is_cancelled', false)
        .order('day_of_week')
        .order('start_time');
      
      if (error) throw error;
      // An open special class has no class; give it the stand-in so readers keep working.
      return (data || []).map((slot: any) => withOpenSessionClass(slot));
    },
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
}

export function useTestimonials(featured = false, limit?: number) {
  return useQuery({
    queryKey: ['testimonials', featured, limit],
    queryFn: async (): Promise<Testimonials[]> => {
      let query = supabase
        .from('testimonials')
        .select('*')
        .eq('is_published', true);
      
      if (featured) {
        query = query.eq('is_featured', true);
      }

      // Oldest first, so a newly shown Google review joins at the end (splitTestimonials()
      // keeps the first three).
      query = query.order('display_order').order('created_at');
      
      if (limit) {
        query = query.limit(limit);
      }
      
      const { data, error } = await query;
      
      if (error) throw error;
      return data || [];
    },
  });
}

export function useMembershipPlans() {
  return useQuery({
    queryKey: ['membership-plans'],
    queryFn: async (): Promise<MembershipPlans[]> => {
      const { data, error } = await supabase
        .from('membership_plans')
        .select('*')
        .eq('is_active', true)
        // Admin-only packages (the Free Trial) are granted by staff - never listed in public pricing.
        .eq('sale_channel', 'public')
        .order('order');

      if (error) throw error;
      return data || [];
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

export function useFAQs(category?: string, limit?: number) {
  return useQuery({
    queryKey: ['faqs', category, limit],
    queryFn: async (): Promise<FAQs[]> => {
      let query = supabase
        .from('faqs')
        .select('*')
        .eq('is_published', true);
      
      if (category) {
        query = query.eq('category', category);
      }
      
      query = query.order('order');
      
      if (limit) {
        query = query.limit(limit);
      }
      
      const { data, error } = await query;
      
      if (error) throw error;
      return data;
    },
  });
}

export function useGallery(category?: string, limit?: number, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['gallery', category, limit],
    enabled: options?.enabled ?? true,
    queryFn: async (): Promise<Gallery[]> => {
      let query = supabase
        .from('gallery')
        .select('*')
        .eq('is_published', true);
      
      if (category) {
        query = query.eq('category', category);
      }
      
      query = query
        .order('display_order', { ascending: true })
        .order('updated_at', { ascending: false })
        .order('created_at', { ascending: true });
      
      if (limit) {
        query = query.limit(limit);
      }
      
      const { data, error } = await query;
      
      if (error) throw error;
      return data;
    },
  });
}

// Shared fetcher: all published rows for a page, newest first so single-section lookups can take
// the latest version. Exported so the app-boot prewarm (App.tsx) can fetch a page's content in a
// single request and prime each per-section cache (['page-section', slug, key]) from it, avoiding
// one round-trip per homepage section. Also backs usePageContent (same ['page-content', slug] key).
export async function fetchPageContentRows(pageSlug: string): Promise<PageContent[]> {
  const { data, error } = await supabase
    .from('page_content')
    .select('*')
    .eq('page_slug', pageSlug)
    .eq('is_published', true)
    .order('updated_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export function usePageContent(pageName: string) {
  return useQuery({
    queryKey: ['page-content', pageName],
    queryFn: () => fetchPageContentRows(pageName),
    enabled: !!pageName,
  });
}

export function useSiteSettings() {
  return useQuery({
    queryKey: ['site-settings'],
    queryFn: async (): Promise<Record<string, any>> => {
      const { data, error } = await supabase
        .from('site_settings')
        .select('*');

      if (error) throw error;

      // Convert array to object for easier access
      const settings: Record<string, any> = {};
      data?.forEach((setting: any) => {
        settings[setting.setting_key] = setting.setting_value;
      });

      return settings;
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

export function useHomepageSection(sectionKey: string) {
  return usePageSection('homepage', sectionKey);
}

// Keeps its own ['page-section', slug, key] cache key: the content editors (HomepageEditor,
// PagesManager) write to it via setQueryData for their live inline-edit preview, so it must NOT
// be merged into the page-content batch key. The homepage waterfall is avoided by priming these
// per-section caches from a single batch fetch at app boot (see App.tsx).
export function usePageSection(pageSlug: string, sectionKey: string) {
  return useQuery({
    queryKey: ['page-section', pageSlug, sectionKey],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('page_content')
        .select('content')
        .eq('page_slug', pageSlug)
        .eq('section_key', sectionKey)
        .eq('is_published', true)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) return null;
      const content = (data?.content as Record<string, any> | null) || {};

      return {
        ...content,
        is_enabled: content?.is_enabled !== false,
      } as Record<string, any>;
    },
  });
}

export function useLocation() {
  return useQuery({
    queryKey: ['location'],
    queryFn: async (): Promise<any> => {
      const { data, error } = await supabase
        .from('locations')
        .select('*')
        .eq('is_active', true)
        .order('is_main_location', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

// Fetch coach → class-name mapping for the public coaches page
export function useCoachClasses(): ReturnType<typeof useQuery<Record<string, string[]>>> {
  return useQuery({
    queryKey: ['coach-class-assignments'],
    queryFn: async (): Promise<Record<string, string[]>> => {
      const { data } = await supabase
        .from('class_schedule')
        .select('coach_id, extra_coach_ids, class:classes!class_schedule_class_id_fkey(name)')
        // The regular roster, so one-time sessions (special classes) stay out of it.
        .is('specific_date', null)
        .eq('is_cancelled', false);

      const map: Record<string, string[]> = {};
      const addToMap = (coachId: string, className: string) => {
        if (!map[coachId]) map[coachId] = [];
        if (!map[coachId].includes(className)) map[coachId].push(className);
      };

      (data || []).forEach((row: any) => {
        const className = row.class?.name;
        if (!className) return;
        if (row.coach_id) addToMap(row.coach_id, className);
        (row.extra_coach_ids || []).forEach((id: string) => addToMap(id, className));
      });

      return map;
    },
    staleTime: PUBLIC_CONTENT_STALE_TIME,
    gcTime: 60 * 60 * 1000,
  });
}

export function useClass(idOrSlug: string) {
  return useQuery({
    queryKey: ['class', idOrSlug],
    queryFn: async (): Promise<Classes | null> => {
      // Try by UUID first
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
      
      if (isUUID) {
        const { data, error } = await supabase
          .from('classes')
          .select('*')
          .eq('id', idOrSlug)
          .eq('is_active', true)
          .maybeSingle();
        if (error) throw error;
        if (data) return data;
      }
      
      // Fallback: try by slug
      const { data, error } = await supabase
        .from('classes')
        .select('*')
        .eq('slug', idOrSlug)
        .eq('is_active', true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!idOrSlug,
  });
}
