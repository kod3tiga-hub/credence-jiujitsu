export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          actor_id: string | null
          actor_recorded: boolean
          category: string
          created_at: string | null
          details: Json | null
          entity_id: string | null
          entity_type: string | null
          id: string
          ip_address: unknown
          new_data: Json | null
          old_data: Json | null
          user_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          actor_recorded?: boolean
          category?: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          actor_recorded?: boolean
          category?: string
          created_at?: string | null
          details?: Json | null
          entity_id?: string | null
          entity_type?: string | null
          id?: string
          ip_address?: unknown
          new_data?: Json | null
          old_data?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "activity_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_managed_accounts: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          last_login_at: string | null
          permissions: Json
          sequence_number: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_login_at?: string | null
          permissions?: Json
          sequence_number?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          last_login_at?: string | null
          permissions?: Json
          sequence_number?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_managed_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_managed_accounts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_path_tables: {
        Row: {
          admin_path: string
          table_name: string
        }
        Insert: {
          admin_path: string
          table_name: string
        }
        Update: {
          admin_path?: string
          table_name?: string
        }
        Relationships: []
      }
      admin_quick_actions: {
        Row: {
          paths: string[]
          updated_at: string
          user_id: string
        }
        Insert: {
          paths?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          paths?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_users: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          permissions: Json | null
          role: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          permissions?: Json | null
          role?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          permissions?: Json | null
          role?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      app_environment: {
        Row: {
          key: string
          value: string
        }
        Insert: {
          key: string
          value: string
        }
        Update: {
          key?: string
          value?: string
        }
        Relationships: []
      }
      app_failures: {
        Row: {
          detail: string | null
          id: string
          kind: string
          occurred_at: string
          path: string | null
          reason: string
          recovered_at: string | null
          role: string
          surface: string
          user_id: string
          what: string
        }
        Insert: {
          detail?: string | null
          id?: string
          kind: string
          occurred_at?: string
          path?: string | null
          reason: string
          recovered_at?: string | null
          role: string
          surface: string
          user_id: string
          what: string
        }
        Update: {
          detail?: string | null
          id?: string
          kind?: string
          occurred_at?: string
          path?: string | null
          reason?: string
          recovered_at?: string | null
          role?: string
          surface?: string
          user_id?: string
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_failures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "app_failures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      ask_unanswered_questions: {
        Row: {
          asked_at: string
          id: string
          page_path: string | null
          question: string
        }
        Insert: {
          asked_at?: string
          id?: string
          page_path?: string | null
          question: string
        }
        Update: {
          asked_at?: string
          id?: string
          page_path?: string | null
          question?: string
        }
        Relationships: []
      }
      automation_settings: {
        Row: {
          category: string | null
          enabled: boolean
          key: string
          message: string
          title: string
          updated_at: string | null
        }
        Insert: {
          category?: string | null
          enabled?: boolean
          key: string
          message: string
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          enabled?: boolean
          key?: string
          message?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      belt_promotions: {
        Row: {
          created_at: string
          from_belt: string | null
          from_stripes: number
          id: string
          instructor_notes: string | null
          member_id: string | null
          promoted_by: string | null
          promotion_date: string
          to_belt: string
          to_stripes: number
          user_id: string | null
        }
        Insert: {
          created_at?: string
          from_belt?: string | null
          from_stripes?: number
          id?: string
          instructor_notes?: string | null
          member_id?: string | null
          promoted_by?: string | null
          promotion_date?: string
          to_belt: string
          to_stripes?: number
          user_id?: string | null
        }
        Update: {
          created_at?: string
          from_belt?: string | null
          from_stripes?: number
          id?: string
          instructor_notes?: string | null
          member_id?: string | null
          promoted_by?: string | null
          promotion_date?: string
          to_belt?: string
          to_stripes?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "belt_promotions_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_cancel_reasons: {
        Row: {
          context: string
          created_at: string
          id: string
          is_hidden: boolean
          kind: string | null
          label: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          context?: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          kind?: string | null
          label: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          context?: string
          created_at?: string
          id?: string
          is_hidden?: boolean
          kind?: string | null
          label?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      booking_events: {
        Row: {
          actor_id: string
          booking_id: string
          created_at: string
          event_type: string
          from_status: string | null
          id: string
          note: string | null
          to_status: string | null
        }
        Insert: {
          actor_id: string
          booking_id: string
          created_at?: string
          event_type: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Update: {
          actor_id?: string
          booking_id?: string
          created_at?: string
          event_type?: string
          from_status?: string | null
          id?: string
          note?: string | null
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "booking_events_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          booked_by: string | null
          booking_date: string
          cancel_kind: string | null
          cancel_note: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          checked_in_at: string | null
          checked_in_by_user_at: string | null
          class_id: string | null
          class_name_snapshot: string | null
          class_time_snapshot: string | null
          coach_id: string | null
          coach_name_snapshot: string | null
          confirmed_by_coach_at: string | null
          created_at: string | null
          id: string
          is_manual: boolean | null
          late_cancel: boolean | null
          member_cancel_count: number
          member_id: string | null
          membership_id: string | null
          notes: string | null
          schedule_id: string | null
          status: string | null
          training_format_snapshot: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          booked_by?: string | null
          booking_date: string
          cancel_kind?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          checked_in_at?: string | null
          checked_in_by_user_at?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          class_time_snapshot?: string | null
          coach_id?: string | null
          coach_name_snapshot?: string | null
          confirmed_by_coach_at?: string | null
          created_at?: string | null
          id?: string
          is_manual?: boolean | null
          late_cancel?: boolean | null
          member_cancel_count?: number
          member_id?: string | null
          membership_id?: string | null
          notes?: string | null
          schedule_id?: string | null
          status?: string | null
          training_format_snapshot?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          booked_by?: string | null
          booking_date?: string
          cancel_kind?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          checked_in_at?: string | null
          checked_in_by_user_at?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          class_time_snapshot?: string | null
          coach_id?: string | null
          coach_name_snapshot?: string | null
          confirmed_by_coach_at?: string | null
          created_at?: string | null
          id?: string
          is_manual?: boolean | null
          late_cancel?: boolean | null
          member_cancel_count?: number
          member_id?: string | null
          membership_id?: string | null
          notes?: string | null
          schedule_id?: string | null
          status?: string | null
          training_format_snapshot?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bookings_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "user_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "public_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      bundle_items: {
        Row: {
          bundle_id: string
          created_at: string
          display_order: number
          fixed_variant_id: string | null
          id: string
          product_id: string
          quantity: number
        }
        Insert: {
          bundle_id: string
          created_at?: string
          display_order?: number
          fixed_variant_id?: string | null
          id?: string
          product_id: string
          quantity?: number
        }
        Update: {
          bundle_id?: string
          created_at?: string
          display_order?: number
          fixed_variant_id?: string | null
          id?: string
          product_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "bundle_items_bundle_id_fkey"
            columns: ["bundle_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_items_fixed_variant_id_fkey"
            columns: ["fixed_variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bundle_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      class_schedule: {
        Row: {
          cancel_note: string | null
          cancellation_reason: string | null
          cancelled_by: string | null
          class_id: string | null
          coach_id: string | null
          created_at: string | null
          day_of_week: number
          end_time: string
          extra_coach_ids: string[] | null
          id: string
          is_active: boolean | null
          is_cancelled: boolean | null
          is_recurring: boolean | null
          location: string | null
          room: string | null
          specific_date: string | null
          start_time: string
          training_format: string | null
          updated_at: string | null
        }
        Insert: {
          cancel_note?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          class_id?: string | null
          coach_id?: string | null
          created_at?: string | null
          day_of_week: number
          end_time: string
          extra_coach_ids?: string[] | null
          id?: string
          is_active?: boolean | null
          is_cancelled?: boolean | null
          is_recurring?: boolean | null
          location?: string | null
          room?: string | null
          specific_date?: string | null
          start_time: string
          training_format?: string | null
          updated_at?: string | null
        }
        Update: {
          cancel_note?: string | null
          cancellation_reason?: string | null
          cancelled_by?: string | null
          class_id?: string | null
          coach_id?: string | null
          created_at?: string | null
          day_of_week?: number
          end_time?: string
          extra_coach_ids?: string[] | null
          id?: string
          is_active?: boolean | null
          is_cancelled?: boolean | null
          is_recurring?: boolean | null
          location?: string | null
          room?: string | null
          specific_date?: string | null
          start_time?: string
          training_format?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "class_schedule_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_schedule_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_schedule_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_schedule_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "public_coaches"
            referencedColumns: ["id"]
          },
        ]
      }
      classes: {
        Row: {
          capacity: number | null
          card_border_color: string | null
          card_dot_color: string | null
          category: string | null
          class_type: string
          created_at: string | null
          day: string | null
          description: string | null
          duration_minutes: number | null
          full_description: string | null
          gender_rule: string
          header_image_url: string | null
          id: string
          image_url: string | null
          instructor_name: string | null
          is_active: boolean | null
          max_age: number | null
          max_capacity: number | null
          min_age: number | null
          name: string
          order: number | null
          skill_level: string | null
          slug: string
          time_slot: string | null
          updated_at: string | null
          what_to_bring: Json | null
          what_you_learn: Json | null
        }
        Insert: {
          capacity?: number | null
          card_border_color?: string | null
          card_dot_color?: string | null
          category?: string | null
          class_type: string
          created_at?: string | null
          day?: string | null
          description?: string | null
          duration_minutes?: number | null
          full_description?: string | null
          gender_rule?: string
          header_image_url?: string | null
          id?: string
          image_url?: string | null
          instructor_name?: string | null
          is_active?: boolean | null
          max_age?: number | null
          max_capacity?: number | null
          min_age?: number | null
          name: string
          order?: number | null
          skill_level?: string | null
          slug: string
          time_slot?: string | null
          updated_at?: string | null
          what_to_bring?: Json | null
          what_you_learn?: Json | null
        }
        Update: {
          capacity?: number | null
          card_border_color?: string | null
          card_dot_color?: string | null
          category?: string | null
          class_type?: string
          created_at?: string | null
          day?: string | null
          description?: string | null
          duration_minutes?: number | null
          full_description?: string | null
          gender_rule?: string
          header_image_url?: string | null
          id?: string
          image_url?: string | null
          instructor_name?: string | null
          is_active?: boolean | null
          max_age?: number | null
          max_capacity?: number | null
          min_age?: number | null
          name?: string
          order?: number | null
          skill_level?: string | null
          slug?: string
          time_slot?: string | null
          updated_at?: string | null
          what_to_bring?: Json | null
          what_you_learn?: Json | null
        }
        Relationships: []
      }
      coach_session_attendance: {
        Row: {
          check_in_status: string
          checked_in_at: string
          checked_out_at: string | null
          checked_out_by: string | null
          class_id: string | null
          class_name_snapshot: string | null
          coach_id: string
          created_at: string
          id: string
          photo_path: string | null
          recorded_by: string | null
          schedule_id: string | null
          scheduled_end_at: string
          scheduled_start_at: string
          session_date: string
          user_id: string | null
        }
        Insert: {
          check_in_status: string
          checked_in_at?: string
          checked_out_at?: string | null
          checked_out_by?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          coach_id: string
          created_at?: string
          id?: string
          photo_path?: string | null
          recorded_by?: string | null
          schedule_id?: string | null
          scheduled_end_at: string
          scheduled_start_at: string
          session_date: string
          user_id?: string | null
        }
        Update: {
          check_in_status?: string
          checked_in_at?: string
          checked_out_at?: string | null
          checked_out_by?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          coach_id?: string
          created_at?: string
          id?: string
          photo_path?: string | null
          recorded_by?: string | null
          schedule_id?: string | null
          scheduled_end_at?: string
          scheduled_start_at?: string
          session_date?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coach_session_attendance_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_checked_out_by_fkey"
            columns: ["checked_out_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "public_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coach_session_attendance_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      coaches: {
        Row: {
          achievements: string | null
          belt_degree: number
          belt_rank: string
          bio: string | null
          certifications: string[] | null
          created_at: string | null
          credentials: string | null
          cta_focus_x: number
          cta_focus_y: number
          cta_zoom: number
          email: string | null
          experience_years: number | null
          full_bio: string | null
          full_name: string | null
          gender: string | null
          hero_image_url: string | null
          hero_zoom: number
          id: string
          is_active: boolean | null
          lineage_chain: Json | null
          metrics_competition_medals: number | null
          metrics_promoted_students: number | null
          metrics_years_teaching: number | null
          name: string
          order: number | null
          phone: string | null
          photo_focus_x: number
          photo_focus_y: number
          photo_url: string | null
          profile_image: string | null
          since_year: number | null
          slug: string
          social_handle: string | null
          social_url: string | null
          specializations: string[] | null
          teaching_philosophy: string | null
          title: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          achievements?: string | null
          belt_degree?: number
          belt_rank: string
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          cta_focus_x?: number
          cta_focus_y?: number
          cta_zoom?: number
          email?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          gender?: string | null
          hero_image_url?: string | null
          hero_zoom?: number
          id?: string
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name: string
          order?: number | null
          phone?: string | null
          photo_focus_x?: number
          photo_focus_y?: number
          photo_url?: string | null
          profile_image?: string | null
          since_year?: number | null
          slug: string
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          achievements?: string | null
          belt_degree?: number
          belt_rank?: string
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          cta_focus_x?: number
          cta_focus_y?: number
          cta_zoom?: number
          email?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          gender?: string | null
          hero_image_url?: string | null
          hero_zoom?: number
          id?: string
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name?: string
          order?: number | null
          phone?: string | null
          photo_focus_x?: number
          photo_focus_y?: number
          photo_url?: string | null
          profile_image?: string | null
          since_year?: number | null
          slug?: string
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coaches_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_divisions: {
        Row: {
          age_group: string
          approval: string
          approved_at: string | null
          approved_by: string | null
          belt: string
          competition_id: string
          created_at: string
          created_by: string | null
          format: string
          id: string
          merged_into: string | null
          origin: string
          updated_at: string
          weight_class: string
        }
        Insert: {
          age_group: string
          approval?: string
          approved_at?: string | null
          approved_by?: string | null
          belt?: string
          competition_id: string
          created_at?: string
          created_by?: string | null
          format: string
          id?: string
          merged_into?: string | null
          origin?: string
          updated_at?: string
          weight_class: string
        }
        Update: {
          age_group?: string
          approval?: string
          approved_at?: string | null
          approved_by?: string | null
          belt?: string
          competition_id?: string
          created_at?: string
          created_by?: string | null
          format?: string
          id?: string
          merged_into?: string | null
          origin?: string
          updated_at?: string
          weight_class?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_divisions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_divisions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_divisions_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_divisions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_divisions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_divisions_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "competition_divisions"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_entries: {
        Row: {
          added_by: string | null
          competition_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          division_id: string
          id: string
          member_id: string
          proof_path: string | null
          proof_url: string | null
          result: string | null
          result_added_by: string | null
          result_confirmed_at: string | null
          result_confirmed_by: string | null
          result_status: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          added_by?: string | null
          competition_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          division_id: string
          id?: string
          member_id: string
          proof_path?: string | null
          proof_url?: string | null
          result?: string | null
          result_added_by?: string | null
          result_confirmed_at?: string | null
          result_confirmed_by?: string | null
          result_status?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          added_by?: string | null
          competition_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          division_id?: string
          id?: string
          member_id?: string
          proof_path?: string | null
          proof_url?: string | null
          result?: string | null
          result_added_by?: string | null
          result_confirmed_at?: string | null
          result_confirmed_by?: string | null
          result_status?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competition_entries_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_added_by_fkey"
            columns: ["added_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_division"
            columns: ["division_id", "competition_id"]
            isOneToOne: false
            referencedRelation: "competition_divisions"
            referencedColumns: ["id", "competition_id"]
          },
          {
            foreignKeyName: "competition_entries_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_result_added_by_fkey"
            columns: ["result_added_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_result_added_by_fkey"
            columns: ["result_added_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_result_confirmed_by_fkey"
            columns: ["result_confirmed_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_result_confirmed_by_fkey"
            columns: ["result_confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      competitions: {
        Row: {
          approval: string
          approved_at: string | null
          approved_by: string | null
          city: string | null
          created_at: string
          created_by: string | null
          description: string | null
          ends_on: string | null
          fee_text: string | null
          id: string
          level: string | null
          merged_into: string | null
          name: string
          organiser: string | null
          origin: string
          poster_url: string | null
          registration_deadline: string | null
          registration_url: string | null
          rules_url: string | null
          starts_on: string
          updated_at: string
          venue: string | null
        }
        Insert: {
          approval?: string
          approved_at?: string | null
          approved_by?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          fee_text?: string | null
          id?: string
          level?: string | null
          merged_into?: string | null
          name: string
          organiser?: string | null
          origin?: string
          poster_url?: string | null
          registration_deadline?: string | null
          registration_url?: string | null
          rules_url?: string | null
          starts_on: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          approval?: string
          approved_at?: string | null
          approved_by?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          ends_on?: string | null
          fee_text?: string | null
          id?: string
          level?: string | null
          merged_into?: string | null
          name?: string
          organiser?: string | null
          origin?: string
          poster_url?: string | null
          registration_deadline?: string | null
          registration_url?: string | null
          rules_url?: string | null
          starts_on?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "competitions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      consent_records: {
        Row: {
          consent_type: string
          created_at: string | null
          granted_at: string
          granted_by_account_id: string | null
          id: string
          ip_address: string | null
          member_id: string
          policy_version: string
          user_agent: string | null
          verification_method: string | null
          withdrawn_at: string | null
        }
        Insert: {
          consent_type: string
          created_at?: string | null
          granted_at?: string
          granted_by_account_id?: string | null
          id?: string
          ip_address?: string | null
          member_id: string
          policy_version: string
          user_agent?: string | null
          verification_method?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          consent_type?: string
          created_at?: string | null
          granted_at?: string
          granted_by_account_id?: string | null
          id?: string
          ip_address?: string | null
          member_id?: string
          policy_version?: string
          user_agent?: string | null
          verification_method?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consent_records_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_submissions: {
        Row: {
          admin_notes: string | null
          created_at: string | null
          email: string
          id: string
          message: string
          name: string
          phone: string | null
          replied_at: string | null
          replied_by: string | null
          status: string | null
          subject: string | null
          updated_at: string | null
        }
        Insert: {
          admin_notes?: string | null
          created_at?: string | null
          email: string
          id?: string
          message: string
          name: string
          phone?: string | null
          replied_at?: string | null
          replied_by?: string | null
          status?: string | null
          subject?: string | null
          updated_at?: string | null
        }
        Update: {
          admin_notes?: string | null
          created_at?: string | null
          email?: string
          id?: string
          message?: string
          name?: string
          phone?: string | null
          replied_at?: string | null
          replied_by?: string | null
          status?: string | null
          subject?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      dashboard_default_layout: {
        Row: {
          cards: Json | null
          id: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          cards?: Json | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cards?: Json | null
          id?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_default_layout_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboard_default_layout_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_layouts: {
        Row: {
          cards: Json | null
          updated_at: string
          user_id: string
        }
        Insert: {
          cards?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          cards?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_layouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboard_layouts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      email_templates: {
        Row: {
          body: string
          created_at: string | null
          id: string
          name: string
          subject: string
          template_type: string
          updated_at: string | null
        }
        Insert: {
          body: string
          created_at?: string | null
          id?: string
          name: string
          subject: string
          template_type?: string
          updated_at?: string | null
        }
        Update: {
          body?: string
          created_at?: string | null
          id?: string
          name?: string
          subject?: string
          template_type?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      faqs: {
        Row: {
          answer: string
          category: string | null
          created_at: string | null
          display_order: number | null
          id: string
          is_active: boolean | null
          is_featured: boolean | null
          is_published: boolean | null
          order: number | null
          question: string
          updated_at: string | null
        }
        Insert: {
          answer: string
          category?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          question: string
          updated_at?: string | null
        }
        Update: {
          answer?: string
          category?: string | null
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          question?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string | null
          id: string
          requester_id: string
          status: string
          updated_at: string | null
        }
        Insert: {
          addressee_id: string
          created_at?: string | null
          id?: string
          requester_id: string
          status?: string
          updated_at?: string | null
        }
        Update: {
          addressee_id?: string
          created_at?: string | null
          id?: string
          requester_id?: string
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_addressee_id_fkey"
            columns: ["addressee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "friendships_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      gallery: {
        Row: {
          category: string
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          image_url: string
          is_active: boolean | null
          is_featured: boolean | null
          is_published: boolean | null
          order: number | null
          tags: string[] | null
          thumbnail_url: string | null
          title: string | null
          updated_at: string | null
          uploaded_at: string | null
          uploaded_by: string | null
        }
        Insert: {
          category?: string
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          updated_at?: string | null
          uploaded_at?: string | null
          uploaded_by?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          tags?: string[] | null
          thumbnail_url?: string | null
          title?: string | null
          updated_at?: string | null
          uploaded_at?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gallery_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gallery_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      guardian_relationships: {
        Row: {
          added_by: string
          can_book: boolean
          can_edit_profile: boolean
          can_pay: boolean
          can_pickup: boolean
          created_at: string | null
          decided_at: string | null
          guardian_account_id: string
          id: string
          is_primary: boolean
          member_id: string
          rejection_reason: string | null
          relationship_type: string | null
          reviewed_by: string | null
          updated_at: string | null
          verification_status: string
          verified_at: string | null
        }
        Insert: {
          added_by: string
          can_book?: boolean
          can_edit_profile?: boolean
          can_pay?: boolean
          can_pickup?: boolean
          created_at?: string | null
          decided_at?: string | null
          guardian_account_id: string
          id?: string
          is_primary?: boolean
          member_id: string
          rejection_reason?: string | null
          relationship_type?: string | null
          reviewed_by?: string | null
          updated_at?: string | null
          verification_status?: string
          verified_at?: string | null
        }
        Update: {
          added_by?: string
          can_book?: boolean
          can_edit_profile?: boolean
          can_pay?: boolean
          can_pickup?: boolean
          created_at?: string | null
          decided_at?: string | null
          guardian_account_id?: string
          id?: string
          is_primary?: boolean
          member_id?: string
          rejection_reason?: string | null
          relationship_type?: string | null
          reviewed_by?: string | null
          updated_at?: string | null
          verification_status?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guardian_relationships_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_coaches: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_coaches_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      households: {
        Row: {
          created_at: string | null
          id: string
          name: string | null
          primary_account_id: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          name?: string | null
          primary_account_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string | null
          primary_account_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      locations: {
        Row: {
          address: string
          amenities: Json | null
          city: string | null
          country: string | null
          created_at: string | null
          email: string | null
          google_maps_url: string | null
          hours_of_operation: Json | null
          id: string
          image_url: string | null
          is_active: boolean | null
          is_main_location: boolean | null
          map_url: string | null
          name: string
          operating_hours: Json | null
          phone: string | null
          postal_code: string | null
          state: string | null
          updated_at: string | null
          whatsapp_number: string | null
        }
        Insert: {
          address: string
          amenities?: Json | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          google_maps_url?: string | null
          hours_of_operation?: Json | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_main_location?: boolean | null
          map_url?: string | null
          name: string
          operating_hours?: Json | null
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          updated_at?: string | null
          whatsapp_number?: string | null
        }
        Update: {
          address?: string
          amenities?: Json | null
          city?: string | null
          country?: string | null
          created_at?: string | null
          email?: string | null
          google_maps_url?: string | null
          hours_of_operation?: Json | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_main_location?: boolean | null
          map_url?: string | null
          name?: string
          operating_hours?: Json | null
          phone?: string | null
          postal_code?: string | null
          state?: string | null
          updated_at?: string | null
          whatsapp_number?: string | null
        }
        Relationships: []
      }
      members: {
        Row: {
          account_id: string | null
          belt_rank: string
          belt_stripes: number | null
          bio: string | null
          created_at: string | null
          dan_degree: number | null
          date_of_birth: string | null
          belt_verified_at: string | null
          declared_belt: string | null
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          experience_level: string | null
          first_time_bjj: boolean | null
          full_name: string
          gender: string | null
          height_cm: number | null
          household_id: string | null
          id: string
          institution: string | null
          is_active: boolean
          is_legacy_override: boolean | null
          is_public: boolean
          joined_at: string | null
          legacy_user_id: string | null
          medical_notes: string | null
          member_type: string
          previous_academy: string | null
          profile_photo_url: string | null
          program_interest: string | null
          referral_source: string | null
          residence_area: string | null
          support_notes: string | null
          updated_at: string | null
          weight_kg: number | null
        }
        Insert: {
          account_id?: string | null
          belt_rank?: string
          belt_stripes?: number | null
          bio?: string | null
          created_at?: string | null
          dan_degree?: number | null
          date_of_birth?: string | null
          belt_verified_at?: string | null
          declared_belt?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          experience_level?: string | null
          first_time_bjj?: boolean | null
          full_name: string
          gender?: string | null
          height_cm?: number | null
          household_id?: string | null
          id?: string
          institution?: string | null
          is_active?: boolean
          is_legacy_override?: boolean | null
          is_public?: boolean
          joined_at?: string | null
          legacy_user_id?: string | null
          medical_notes?: string | null
          member_type?: string
          previous_academy?: string | null
          profile_photo_url?: string | null
          program_interest?: string | null
          referral_source?: string | null
          residence_area?: string | null
          support_notes?: string | null
          updated_at?: string | null
          weight_kg?: number | null
        }
        Update: {
          account_id?: string | null
          belt_rank?: string
          belt_stripes?: number | null
          bio?: string | null
          created_at?: string | null
          dan_degree?: number | null
          date_of_birth?: string | null
          belt_verified_at?: string | null
          declared_belt?: string | null
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          experience_level?: string | null
          first_time_bjj?: boolean | null
          full_name?: string
          gender?: string | null
          height_cm?: number | null
          household_id?: string | null
          id?: string
          institution?: string | null
          is_active?: boolean
          is_legacy_override?: boolean | null
          is_public?: boolean
          joined_at?: string | null
          legacy_user_id?: string | null
          medical_notes?: string | null
          member_type?: string
          previous_academy?: string | null
          profile_photo_url?: string | null
          program_interest?: string | null
          referral_source?: string | null
          residence_area?: string | null
          support_notes?: string | null
          updated_at?: string | null
          weight_kg?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "members_household_id_fkey"
            columns: ["household_id"]
            isOneToOne: false
            referencedRelation: "households"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_legacy_user_id_fkey"
            columns: ["legacy_user_id"]
            isOneToOne: true
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "members_legacy_user_id_fkey"
            columns: ["legacy_user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      membership_plans: {
        Row: {
          access_track: string | null
          booking_limit: number | null
          card_color: string | null
          class_access: Json
          classes_per_week: number | null
          created_at: string | null
          currency: string | null
          description: string | null
          duration_days: number | null
          duration_months: number | null
          features: Json | null
          id: string
          is_active: boolean | null
          name: string
          order: number | null
          plan_type: string
          price: number
          sale_channel: string
          slug: string
          target_audience: string
          updated_at: string | null
        }
        Insert: {
          access_track?: string | null
          booking_limit?: number | null
          card_color?: string | null
          class_access?: Json
          classes_per_week?: number | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          duration_days?: number | null
          duration_months?: number | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name: string
          order?: number | null
          plan_type: string
          price: number
          sale_channel?: string
          slug: string
          target_audience: string
          updated_at?: string | null
        }
        Update: {
          access_track?: string | null
          booking_limit?: number | null
          card_color?: string | null
          class_access?: Json
          classes_per_week?: number | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          duration_days?: number | null
          duration_months?: number | null
          features?: Json | null
          id?: string
          is_active?: boolean | null
          name?: string
          order?: number | null
          plan_type?: string
          price?: number
          sale_channel?: string
          slug?: string
          target_audience?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      news_draft_log: {
        Row: {
          created_at: string
          decided_by: string | null
          draft_kind: string
          id: string
          item_id: string | null
          source_key: string
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          decided_by?: string | null
          draft_kind: string
          id?: string
          item_id?: string | null
          source_key: string
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_by?: string | null
          draft_kind?: string
          id?: string
          item_id?: string | null
          source_key?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "news_draft_log_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_draft_log_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_draft_log_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
        ]
      }
      news_item_tags: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          item_id: string
          member_id: string
          show_name: boolean
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id: string
          member_id: string
          show_name?: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          item_id?: string
          member_id?: string
          show_name?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "news_item_tags_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_item_tags_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_item_tags_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "news_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_item_tags_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
        ]
      }
      news_items: {
        Row: {
          audience: string
          bar_ends_at: string | null
          bar_label: string | null
          bar_order: number
          bar_starts_at: string | null
          body: string | null
          competition_id: string | null
          cover_image_url: string | null
          created_at: string
          created_by: string | null
          ends_at: string | null
          external_url: string | null
          id: string
          in_bar: boolean
          is_important: boolean
          kind: string
          legacy_announcement_id: string | null
          publish_at: string | null
          send_notification: boolean
          slug: string | null
          special_class_id: string | null
          starts_at: string | null
          status: string
          summary: string | null
          title: string
          updated_at: string
          updated_by: string | null
          venue: string | null
        }
        Insert: {
          audience?: string
          bar_ends_at?: string | null
          bar_label?: string | null
          bar_order?: number
          bar_starts_at?: string | null
          body?: string | null
          competition_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          external_url?: string | null
          id?: string
          in_bar?: boolean
          is_important?: boolean
          kind: string
          legacy_announcement_id?: string | null
          publish_at?: string | null
          send_notification?: boolean
          slug?: string | null
          special_class_id?: string | null
          starts_at?: string | null
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
        }
        Update: {
          audience?: string
          bar_ends_at?: string | null
          bar_label?: string | null
          bar_order?: number
          bar_starts_at?: string | null
          body?: string | null
          competition_id?: string | null
          cover_image_url?: string | null
          created_at?: string
          created_by?: string | null
          ends_at?: string | null
          external_url?: string | null
          id?: string
          in_bar?: boolean
          is_important?: boolean
          kind?: string
          legacy_announcement_id?: string | null
          publish_at?: string | null
          send_notification?: boolean
          slug?: string | null
          special_class_id?: string | null
          starts_at?: string | null
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          updated_by?: string | null
          venue?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "news_items_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_special_class_id_fkey"
            columns: ["special_class_id"]
            isOneToOne: true
            referencedRelation: "special_classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "news_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_dispatch_log: {
        Row: {
          kind: string
          ref: string
          sent_at: string
        }
        Insert: {
          kind: string
          ref: string
          sent_at?: string
        }
        Update: {
          kind?: string
          ref?: string
          sent_at?: string
        }
        Relationships: []
      }
      notification_templates: {
        Row: {
          category: string
          created_at: string | null
          id: string
          is_active: boolean
          label: string
          message: string
          order: number
          title: string
          updated_at: string | null
        }
        Insert: {
          category?: string
          created_at?: string | null
          id?: string
          is_active?: boolean
          label: string
          message: string
          order?: number
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          id?: string
          is_active?: boolean
          label?: string
          message?: string
          order?: number
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          automation_key: string | null
          category: string | null
          created_at: string | null
          email_kind: string | null
          email_sent_at: string | null
          id: string
          is_read: boolean | null
          item_date: string | null
          item_id: string | null
          item_kind: string | null
          link_to: string | null
          message: string
          push_sent_at: string | null
          sent_by: string | null
          title: string
          user_id: string
        }
        Insert: {
          automation_key?: string | null
          category?: string | null
          created_at?: string | null
          email_kind?: string | null
          email_sent_at?: string | null
          id?: string
          is_read?: boolean | null
          item_date?: string | null
          item_id?: string | null
          item_kind?: string | null
          link_to?: string | null
          message: string
          push_sent_at?: string | null
          sent_by?: string | null
          title: string
          user_id: string
        }
        Update: {
          automation_key?: string | null
          category?: string | null
          created_at?: string | null
          email_kind?: string | null
          email_sent_at?: string | null
          id?: string
          is_read?: boolean | null
          item_date?: string | null
          item_id?: string | null
          item_kind?: string | null
          link_to?: string | null
          message?: string
          push_sent_at?: string | null
          sent_by?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_sent_by_fkey"
            columns: ["sent_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      package_requests: {
        Row: {
          beneficiary_member_id: string | null
          cancel_note: string | null
          cancel_reason: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decline_reason: string | null
          id: string
          invoice_id: string | null
          membership_plan_id: string | null
          note: string | null
          program_interest: string | null
          source: string
          status: string
          user_id: string
        }
        Insert: {
          beneficiary_member_id?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          invoice_id?: string | null
          membership_plan_id?: string | null
          note?: string | null
          program_interest?: string | null
          source?: string
          status?: string
          user_id: string
        }
        Update: {
          beneficiary_member_id?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          id?: string
          invoice_id?: string | null
          membership_plan_id?: string | null
          note?: string | null
          program_interest?: string | null
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_requests_beneficiary_member_id_fkey"
            columns: ["beneficiary_member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "payment_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_membership_plan_id_fkey"
            columns: ["membership_plan_id"]
            isOneToOne: false
            referencedRelation: "membership_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "package_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      page_content: {
        Row: {
          content: Json
          content_text: string | null
          content_type: string | null
          created_at: string | null
          id: string
          is_published: boolean | null
          order: number | null
          page_name: string | null
          page_slug: string
          section_key: string
          section_name: string | null
          updated_at: string | null
        }
        Insert: {
          content?: Json
          content_text?: string | null
          content_type?: string | null
          created_at?: string | null
          id?: string
          is_published?: boolean | null
          order?: number | null
          page_name?: string | null
          page_slug: string
          section_key: string
          section_name?: string | null
          updated_at?: string | null
        }
        Update: {
          content?: Json
          content_text?: string | null
          content_type?: string | null
          created_at?: string | null
          id?: string
          is_published?: boolean | null
          order?: number | null
          page_name?: string | null
          page_slug?: string
          section_key?: string
          section_name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      partnership_inquiries: {
        Row: {
          admin_note: string | null
          brand: string | null
          created_at: string
          email: string | null
          id: string
          message: string
          name: string
          partnership_type: string
          phone: string
          status: string
          status_changed_at: string
          updated_at: string
        }
        Insert: {
          admin_note?: string | null
          brand?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message: string
          name: string
          partnership_type: string
          phone: string
          status?: string
          status_changed_at?: string
          updated_at?: string
        }
        Update: {
          admin_note?: string | null
          brand?: string | null
          created_at?: string
          email?: string | null
          id?: string
          message?: string
          name?: string
          partnership_type?: string
          phone?: string
          status?: string
          status_changed_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      payment_history: {
        Row: {
          amount: number
          beneficiary_member_id: string | null
          created_at: string | null
          id: string
          invoice_id: string
          membership_id: string | null
          membership_plan_id: string | null
          notes: string | null
          paid_at: string | null
          payer_account_id: string | null
          payment_date: string
          payment_method: string | null
          payment_proof_url: string | null
          processed_at: string | null
          processed_by: string | null
          proof_image_url: string | null
          rejection_note: string | null
          rejection_reason: string | null
          status: string | null
          uploaded_at: string | null
          uploaded_by: string | null
          user_id: string
        }
        Insert: {
          amount: number
          beneficiary_member_id?: string | null
          created_at?: string | null
          id?: string
          invoice_id: string
          membership_id?: string | null
          membership_plan_id?: string | null
          notes?: string | null
          paid_at?: string | null
          payer_account_id?: string | null
          payment_date?: string
          payment_method?: string | null
          payment_proof_url?: string | null
          processed_at?: string | null
          processed_by?: string | null
          proof_image_url?: string | null
          rejection_note?: string | null
          rejection_reason?: string | null
          status?: string | null
          uploaded_at?: string | null
          uploaded_by?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          beneficiary_member_id?: string | null
          created_at?: string | null
          id?: string
          invoice_id?: string
          membership_id?: string | null
          membership_plan_id?: string | null
          notes?: string | null
          paid_at?: string | null
          payer_account_id?: string | null
          payment_date?: string
          payment_method?: string | null
          payment_proof_url?: string | null
          processed_at?: string | null
          processed_by?: string | null
          proof_image_url?: string | null
          rejection_note?: string | null
          rejection_reason?: string | null
          status?: string | null
          uploaded_at?: string | null
          uploaded_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_history_beneficiary_member_id_fkey"
            columns: ["beneficiary_member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "payment_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "user_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_membership_plan_id_fkey"
            columns: ["membership_plan_id"]
            isOneToOne: false
            referencedRelation: "membership_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_invoices: {
        Row: {
          amount: number
          beneficiary_member_id: string | null
          billed_email_snapshot: string | null
          billed_name_snapshot: string | null
          billed_phone_snapshot: string | null
          booking_limit_snapshot: number | null
          duration_days_snapshot: number | null
          cancel_note: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          child_name_snapshot: string | null
          created_at: string
          created_by: string | null
          duration_months_snapshot: number | null
          id: string
          invoice_number: string
          membership_id: string | null
          membership_plan_id: string | null
          notes: string | null
          paid_at: string | null
          plan_audience_snapshot: string | null
          plan_name_snapshot: string | null
          plan_type_snapshot: string | null
          source: string
          start_date: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          amount: number
          beneficiary_member_id?: string | null
          billed_email_snapshot?: string | null
          billed_name_snapshot?: string | null
          billed_phone_snapshot?: string | null
          booking_limit_snapshot?: number | null
          duration_days_snapshot?: number | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          child_name_snapshot?: string | null
          created_at?: string
          created_by?: string | null
          duration_months_snapshot?: number | null
          id?: string
          invoice_number: string
          membership_id?: string | null
          membership_plan_id?: string | null
          notes?: string | null
          paid_at?: string | null
          plan_audience_snapshot?: string | null
          plan_name_snapshot?: string | null
          plan_type_snapshot?: string | null
          source?: string
          start_date: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          beneficiary_member_id?: string | null
          billed_email_snapshot?: string | null
          billed_name_snapshot?: string | null
          billed_phone_snapshot?: string | null
          booking_limit_snapshot?: number | null
          duration_days_snapshot?: number | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          child_name_snapshot?: string | null
          created_at?: string
          created_by?: string | null
          duration_months_snapshot?: number | null
          id?: string
          invoice_number?: string
          membership_id?: string | null
          membership_plan_id?: string | null
          notes?: string | null
          paid_at?: string | null
          plan_audience_snapshot?: string | null
          plan_name_snapshot?: string | null
          plan_type_snapshot?: string | null
          source?: string
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_invoices_beneficiary_member_id_fkey"
            columns: ["beneficiary_member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_membership_id_fkey"
            columns: ["membership_id"]
            isOneToOne: false
            referencedRelation: "user_memberships"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_membership_plan_id_fkey"
            columns: ["membership_plan_id"]
            isOneToOne: false
            referencedRelation: "membership_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_invoices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_proof_edits: {
        Row: {
          created_at: string | null
          edited_by: string
          id: string
          new_proof_url: string | null
          old_proof_url: string | null
          payment_id: string
          reason: string
        }
        Insert: {
          created_at?: string | null
          edited_by: string
          id?: string
          new_proof_url?: string | null
          old_proof_url?: string | null
          payment_id: string
          reason: string
        }
        Update: {
          created_at?: string | null
          edited_by?: string
          id?: string
          new_proof_url?: string | null
          old_proof_url?: string | null
          payment_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_proof_edits_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_history"
            referencedColumns: ["id"]
          },
        ]
      }
      product_variants: {
        Row: {
          colour: string | null
          created_at: string
          display_order: number
          id: string
          is_active: boolean
          price: number
          product_id: string
          size: string | null
          stock: number
          updated_at: string
        }
        Insert: {
          colour?: string | null
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          price: number
          product_id: string
          size?: string | null
          stock?: number
          updated_at?: string
        }
        Update: {
          colour?: string | null
          created_at?: string
          display_order?: number
          id?: string
          is_active?: boolean
          price?: number
          product_id?: string
          size?: string | null
          stock?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string | null
          created_at: string | null
          description: string | null
          display_order: number | null
          id: string
          image_url: string | null
          images: Json
          is_active: boolean | null
          is_bundle: boolean
          name: string
          price: number
          sale_ends_at: string | null
          sale_percent: number | null
          updated_at: string | null
          uses_gi_sizing: boolean
        }
        Insert: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          images?: Json
          is_active?: boolean | null
          is_bundle?: boolean
          name: string
          price?: number
          sale_ends_at?: string | null
          sale_percent?: number | null
          updated_at?: string | null
          uses_gi_sizing?: boolean
        }
        Update: {
          category?: string | null
          created_at?: string | null
          description?: string | null
          display_order?: number | null
          id?: string
          image_url?: string | null
          images?: Json
          is_active?: boolean | null
          is_bundle?: boolean
          name?: string
          price?: number
          sale_ends_at?: string | null
          sale_percent?: number | null
          updated_at?: string | null
          uses_gi_sizing?: boolean
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          created_at: string
          last_seen_at: string
          subscription_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          last_seen_at?: string
          subscription_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_seen_at?: string
          subscription_id?: string
          user_id?: string
        }
        Relationships: []
      }
      rate_limit_log: {
        Row: {
          key: string
          request_count: number
          window_start: string
        }
        Insert: {
          key: string
          request_count?: number
          window_start: string
        }
        Update: {
          key?: string
          request_count?: number
          window_start?: string
        }
        Relationships: []
      }
      registrations: {
        Row: {
          created_at: string | null
          id: string
          package_id: string | null
          payment_id: string | null
          registered_at: string | null
          registration_type: string
          status: string
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          package_id?: string | null
          payment_id?: string | null
          registered_at?: string | null
          registration_type?: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          package_id?: string | null
          payment_id?: string | null
          registered_at?: string | null
          registration_type?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "registrations_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "membership_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payment_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "registrations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      report_email_recipients: {
        Row: {
          created_at: string
          created_by: string | null
          email: string
          id: string
          name: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          email: string
          id?: string
          name?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          name?: string | null
        }
        Relationships: []
      }
      schedule_change_notice_queue: {
        Row: {
          created_at: string
          schedule_id: string
          send_after: string
          session_date: string
          told_coaches: string | null
          told_time: string | null
        }
        Insert: {
          created_at?: string
          schedule_id: string
          send_after: string
          session_date: string
          told_coaches?: string | null
          told_time?: string | null
        }
        Update: {
          created_at?: string
          schedule_id?: string
          send_after?: string
          session_date?: string
          told_coaches?: string | null
          told_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_change_notice_queue_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_overrides: {
        Row: {
          cancel_note: string | null
          cancel_reason: string | null
          cancelled_by: string | null
          class_id: string
          coach_id: string | null
          created_at: string | null
          end_time: string
          extra_coach_ids: string[]
          id: string
          is_cancelled: boolean | null
          override_date: string
          override_type: string
          room: string | null
          schedule_id: string | null
          start_time: string
          training_format: string | null
        }
        Insert: {
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_by?: string | null
          class_id: string
          coach_id?: string | null
          created_at?: string | null
          end_time: string
          extra_coach_ids?: string[]
          id?: string
          is_cancelled?: boolean | null
          override_date: string
          override_type?: string
          room?: string | null
          schedule_id?: string | null
          start_time: string
          training_format?: string | null
        }
        Update: {
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_by?: string | null
          class_id?: string
          coach_id?: string | null
          created_at?: string | null
          end_time?: string
          extra_coach_ids?: string[]
          id?: string
          is_cancelled?: boolean | null
          override_date?: string
          override_type?: string
          room?: string | null
          schedule_id?: string | null
          start_time?: string
          training_format?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "schedule_overrides_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_overrides_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_overrides_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "coaches_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_overrides_coach_id_fkey"
            columns: ["coach_id"]
            isOneToOne: false
            referencedRelation: "public_coaches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_overrides_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
        ]
      }
      session_photos: {
        Row: {
          archived_at: string | null
          caption: string | null
          class_id: string | null
          class_name_snapshot: string | null
          created_at: string
          drive_file_id: string | null
          drive_url: string | null
          gallery_id: string | null
          id: string
          removed_at: string | null
          removed_by: string | null
          schedule_id: string | null
          session_date: string
          storage_path: string
          storage_removed_at: string | null
          uploaded_by: string | null
        }
        Insert: {
          archived_at?: string | null
          caption?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          created_at?: string
          drive_file_id?: string | null
          drive_url?: string | null
          gallery_id?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          schedule_id?: string | null
          session_date: string
          storage_path: string
          storage_removed_at?: string | null
          uploaded_by?: string | null
        }
        Update: {
          archived_at?: string | null
          caption?: string | null
          class_id?: string | null
          class_name_snapshot?: string | null
          created_at?: string
          drive_file_id?: string | null
          drive_url?: string | null
          gallery_id?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          schedule_id?: string | null
          session_date?: string
          storage_path?: string
          storage_removed_at?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_photos_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_gallery_id_fkey"
            columns: ["gallery_id"]
            isOneToOne: false
            referencedRelation: "gallery"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          event: string
          id: string
          note: string | null
          order_id: string
        }
        Insert: {
          actor_id?: string | null
          created_at?: string
          event: string
          id?: string
          note?: string | null
          order_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          event?: string
          id?: string
          note?: string | null
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "shop_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_order_lines: {
        Row: {
          colour_snapshot: string | null
          created_at: string
          id: string
          line_total: number | null
          order_id: string
          parent_line_id: string | null
          product_id: string
          product_name_snapshot: string
          quantity: number
          regular_price: number
          size_snapshot: string | null
          unit_price: number
          variant_id: string | null
        }
        Insert: {
          colour_snapshot?: string | null
          created_at?: string
          id?: string
          line_total?: number | null
          order_id: string
          parent_line_id?: string | null
          product_id: string
          product_name_snapshot: string
          quantity: number
          regular_price: number
          size_snapshot?: string | null
          unit_price: number
          variant_id?: string | null
        }
        Update: {
          colour_snapshot?: string | null
          created_at?: string
          id?: string
          line_total?: number | null
          order_id?: string
          parent_line_id?: string | null
          product_id?: string
          product_name_snapshot?: string
          quantity?: number
          regular_price?: number
          size_snapshot?: string | null
          unit_price?: number
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "shop_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_lines_parent_line_id_fkey"
            columns: ["parent_line_id"]
            isOneToOne: false
            referencedRelation: "shop_order_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_order_lines_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_orders: {
        Row: {
          admin_notes: string | null
          cancel_note: string | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          checkout_method: string
          created_at: string
          created_by: string | null
          denied_at: string | null
          denied_note: string | null
          denied_reason: string | null
          expired_at: string | null
          expires_on: string | null
          handed_over_by: string | null
          id: string
          legacy_merch_order_id: string | null
          order_number: string
          paid_at: string | null
          paid_method: string | null
          payment_proof_path: string | null
          picked_up_at: string | null
          proof_submitted_at: string | null
          ready_at: string | null
          source: string
          status: string
          total_amount: number
          updated_at: string
          user_id: string | null
          verified_at: string | null
          verified_by: string | null
          walk_in_name: string | null
        }
        Insert: {
          admin_notes?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          checkout_method: string
          created_at?: string
          created_by?: string | null
          denied_at?: string | null
          denied_note?: string | null
          denied_reason?: string | null
          expired_at?: string | null
          expires_on?: string | null
          handed_over_by?: string | null
          id?: string
          legacy_merch_order_id?: string | null
          order_number: string
          paid_at?: string | null
          paid_method?: string | null
          payment_proof_path?: string | null
          picked_up_at?: string | null
          proof_submitted_at?: string | null
          ready_at?: string | null
          source?: string
          status: string
          total_amount: number
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
          walk_in_name?: string | null
        }
        Update: {
          admin_notes?: string | null
          cancel_note?: string | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          checkout_method?: string
          created_at?: string
          created_by?: string | null
          denied_at?: string | null
          denied_note?: string | null
          denied_reason?: string | null
          expired_at?: string | null
          expires_on?: string | null
          handed_over_by?: string | null
          id?: string
          legacy_merch_order_id?: string | null
          order_number?: string
          paid_at?: string | null
          paid_method?: string | null
          payment_proof_path?: string | null
          picked_up_at?: string | null
          proof_submitted_at?: string | null
          ready_at?: string | null
          source?: string
          status?: string
          total_amount?: number
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
          walk_in_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_orders_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_handed_over_by_fkey"
            columns: ["handed_over_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_handed_over_by_fkey"
            columns: ["handed_over_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_orders_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_settings: {
        Row: {
          desk_expiry_days: number
          id: boolean
          low_stock_threshold: number
          max_unpaid_orders: number
          transfer_expiry_days: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          desk_expiry_days?: number
          id?: boolean
          low_stock_threshold?: number
          max_unpaid_orders?: number
          transfer_expiry_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          desk_expiry_days?: number
          id?: boolean
          low_stock_threshold?: number
          max_unpaid_orders?: number
          transfer_expiry_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shop_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      shop_stock_requests: {
        Row: {
          created_at: string
          id: string
          notified_at: string | null
          user_id: string
          variant_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          notified_at?: string | null
          user_id: string
          variant_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notified_at?: string | null
          user_id?: string
          variant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shop_stock_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_stock_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shop_stock_requests_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          created_at: string | null
          description: string | null
          setting_key: string
          setting_value: string
          type: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          setting_key: string
          setting_value: string
          type?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          setting_key?: string
          setting_value?: string
          type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      size_guide_rows: {
        Row: {
          category: string
          created_at: string | null
          display_order: number
          id: string
          measurements: Json
          size_label: string
        }
        Insert: {
          category: string
          created_at?: string | null
          display_order?: number
          id?: string
          measurements?: Json
          size_label: string
        }
        Update: {
          category?: string
          created_at?: string | null
          display_order?: number
          id?: string
          measurements?: Json
          size_label?: string
        }
        Relationships: []
      }
      special_classes: {
        Row: {
          age_group: string
          coach_display: string | null
          created_at: string
          description: string | null
          highlights: string[]
          id: string
          label: string
          poster_url: string | null
          price_label: string | null
          price_note: string | null
          schedule_id: string
          session_date: string
          title: string
          updated_at: string
        }
        Insert: {
          age_group?: string
          coach_display?: string | null
          created_at?: string
          description?: string | null
          highlights?: string[]
          id?: string
          label?: string
          poster_url?: string | null
          price_label?: string | null
          price_note?: string | null
          schedule_id: string
          session_date: string
          title: string
          updated_at?: string
        }
        Update: {
          age_group?: string
          coach_display?: string | null
          created_at?: string
          description?: string | null
          highlights?: string[]
          id?: string
          label?: string
          poster_url?: string | null
          price_label?: string | null
          price_note?: string | null
          schedule_id?: string
          session_date?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "special_classes_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "class_schedule"
            referencedColumns: ["id"]
          },
        ]
      }
      testimonials: {
        Row: {
          author_name: string | null
          author_photo_url: string | null
          class_type: string | null
          content: string
          created_at: string | null
          display_order: number | null
          id: string
          is_active: boolean | null
          is_featured: boolean | null
          is_published: boolean | null
          order: number | null
          rating: number | null
          screenshot_height: number | null
          screenshot_url: string | null
          screenshot_width: number | null
          source: string
          source_author_profile_url: string | null
          source_published_at: string | null
          source_review_id: string | null
          source_review_url: string | null
          student_image: string | null
          student_name: string | null
          updated_at: string | null
        }
        Insert: {
          author_name?: string | null
          author_photo_url?: string | null
          class_type?: string | null
          content: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          rating?: number | null
          screenshot_height?: number | null
          screenshot_url?: string | null
          screenshot_width?: number | null
          source?: string
          source_author_profile_url?: string | null
          source_published_at?: string | null
          source_review_id?: string | null
          source_review_url?: string | null
          student_image?: string | null
          student_name?: string | null
          updated_at?: string | null
        }
        Update: {
          author_name?: string | null
          author_photo_url?: string | null
          class_type?: string | null
          content?: string
          created_at?: string | null
          display_order?: number | null
          id?: string
          is_active?: boolean | null
          is_featured?: boolean | null
          is_published?: boolean | null
          order?: number | null
          rating?: number | null
          screenshot_height?: number | null
          screenshot_url?: string | null
          screenshot_width?: number | null
          source?: string
          source_author_profile_url?: string | null
          source_published_at?: string | null
          source_review_id?: string | null
          source_review_url?: string | null
          student_image?: string | null
          student_name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      user_memberships: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          bookings_remaining: number | null
          category: string | null
          created_at: string | null
          end_date: string | null
          id: string
          member_id: string | null
          notes: string | null
          plan_id: string | null
          start_date: string | null
          status: string
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          bookings_remaining?: number | null
          category?: string | null
          created_at?: string | null
          end_date?: string | null
          id?: string
          member_id?: string | null
          notes?: string | null
          plan_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          bookings_remaining?: number | null
          category?: string | null
          created_at?: string | null
          end_date?: string | null
          id?: string
          member_id?: string | null
          notes?: string | null
          plan_id?: string | null
          start_date?: string | null
          status?: string
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_memberships_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_activated_by_fkey"
            columns: ["activated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "membership_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_memberships_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      users: {
        Row: {
          belt_answered_at: string | null
          belt_rank: string
          belt_stripes: number | null
          bio: string | null
          cover_photo_url: string | null
          created_at: string | null
          dan_degree: number | null
          date_of_birth: string | null
          belt_verified_at: string | null
          declared_belt: string | null
          email: string
          emergency_contact_name: string | null
          emergency_contact_phone: string | null
          experience_level: string | null
          first_time_bjj: boolean | null
          full_name: string
          gender: string | null
          has_used_free_trial: boolean | null
          height_cm: number | null
          id: string
          institution: string | null
          is_active: boolean | null
          is_legacy_override: boolean | null
          joined_at: string | null
          notification_prefs: Json
          phone: string | null
          previous_academy: string | null
          privacy_prefs: Json
          profile_photo_url: string | null
          program_interest: string | null
          referral_source: string | null
          residence_area: string | null
          tour_state: string | null
          updated_at: string | null
          weight_kg: number | null
          welcome_email_sent_at: string | null
        }
        Insert: {
          belt_answered_at?: string | null
          belt_rank?: string
          belt_stripes?: number | null
          bio?: string | null
          cover_photo_url?: string | null
          created_at?: string | null
          dan_degree?: number | null
          date_of_birth?: string | null
          belt_verified_at?: string | null
          declared_belt?: string | null
          email: string
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          experience_level?: string | null
          first_time_bjj?: boolean | null
          full_name: string
          gender?: string | null
          has_used_free_trial?: boolean | null
          height_cm?: number | null
          id: string
          institution?: string | null
          is_active?: boolean | null
          is_legacy_override?: boolean | null
          joined_at?: string | null
          notification_prefs?: Json
          phone?: string | null
          previous_academy?: string | null
          privacy_prefs?: Json
          profile_photo_url?: string | null
          program_interest?: string | null
          referral_source?: string | null
          residence_area?: string | null
          tour_state?: string | null
          updated_at?: string | null
          weight_kg?: number | null
          welcome_email_sent_at?: string | null
        }
        Update: {
          belt_answered_at?: string | null
          belt_rank?: string
          belt_stripes?: number | null
          bio?: string | null
          cover_photo_url?: string | null
          created_at?: string | null
          dan_degree?: number | null
          date_of_birth?: string | null
          belt_verified_at?: string | null
          declared_belt?: string | null
          email?: string
          emergency_contact_name?: string | null
          emergency_contact_phone?: string | null
          experience_level?: string | null
          first_time_bjj?: boolean | null
          full_name?: string
          gender?: string | null
          has_used_free_trial?: boolean | null
          height_cm?: number | null
          id?: string
          institution?: string | null
          is_active?: boolean | null
          is_legacy_override?: boolean | null
          joined_at?: string | null
          notification_prefs?: Json
          phone?: string | null
          previous_academy?: string | null
          privacy_prefs?: Json
          profile_photo_url?: string | null
          program_interest?: string | null
          referral_source?: string | null
          residence_area?: string | null
          tour_state?: string | null
          updated_at?: string | null
          weight_kg?: number | null
          welcome_email_sent_at?: string | null
        }
        Relationships: []
      }
      waiver_signatures: {
        Row: {
          assisted_by: string | null
          id: string
          image_path: string | null
          ip_address: string | null
          kind: string
          member_id: string
          signed_at: string
          signer_account_id: string
          signer_name: string
          text_hash: string
          typed_name: string | null
          user_agent: string | null
          waiver_version: string
        }
        Insert: {
          assisted_by?: string | null
          id?: string
          image_path?: string | null
          ip_address?: string | null
          kind: string
          member_id: string
          signed_at?: string
          signer_account_id: string
          signer_name: string
          text_hash: string
          typed_name?: string | null
          user_agent?: string | null
          waiver_version: string
        }
        Update: {
          assisted_by?: string | null
          id?: string
          image_path?: string | null
          ip_address?: string | null
          kind?: string
          member_id?: string
          signed_at?: string
          signer_account_id?: string
          signer_name?: string
          text_hash?: string
          typed_name?: string | null
          user_agent?: string | null
          waiver_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiver_signatures_assisted_by_fkey"
            columns: ["assisted_by"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_signatures_assisted_by_fkey"
            columns: ["assisted_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_signatures_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_signatures_signer_account_id_fkey"
            columns: ["signer_account_id"]
            isOneToOne: false
            referencedRelation: "public_user_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_signatures_signer_account_id_fkey"
            columns: ["signer_account_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_signatures_waiver_version_fkey"
            columns: ["waiver_version"]
            isOneToOne: false
            referencedRelation: "waiver_versions"
            referencedColumns: ["version"]
          },
        ]
      }
      waiver_versions: {
        Row: {
          note: string | null
          published_at: string
          version: string
        }
        Insert: {
          note?: string | null
          published_at?: string
          version: string
        }
        Update: {
          note?: string | null
          published_at?: string
          version?: string
        }
        Relationships: []
      }
    }
    Views: {
      coaches_public: {
        Row: {
          achievements: string | null
          belt_rank: string | null
          bio: string | null
          certifications: string[] | null
          created_at: string | null
          credentials: string | null
          experience_years: number | null
          full_bio: string | null
          full_name: string | null
          id: string | null
          is_active: boolean | null
          lineage_chain: Json | null
          metrics_competition_medals: number | null
          metrics_promoted_students: number | null
          metrics_years_teaching: number | null
          name: string | null
          order: number | null
          photo_focus_x: number | null
          photo_focus_y: number | null
          photo_url: string | null
          profile_image: string | null
          slug: string | null
          social_handle: string | null
          social_url: string | null
          specializations: string[] | null
          teaching_philosophy: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          achievements?: string | null
          belt_rank?: string | null
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          id?: string | null
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name?: string | null
          order?: number | null
          photo_focus_x?: number | null
          photo_focus_y?: number | null
          photo_url?: string | null
          profile_image?: string | null
          slug?: string | null
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          achievements?: string | null
          belt_rank?: string | null
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          id?: string | null
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name?: string | null
          order?: number | null
          photo_focus_x?: number | null
          photo_focus_y?: number | null
          photo_url?: string | null
          profile_image?: string | null
          slug?: string | null
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      public_coaches: {
        Row: {
          achievements: string | null
          belt_rank: string | null
          bio: string | null
          certifications: string[] | null
          created_at: string | null
          credentials: string | null
          experience_years: number | null
          full_bio: string | null
          full_name: string | null
          id: string | null
          is_active: boolean | null
          lineage_chain: Json | null
          metrics_competition_medals: number | null
          metrics_promoted_students: number | null
          metrics_years_teaching: number | null
          name: string | null
          order: number | null
          photo_focus_x: number | null
          photo_focus_y: number | null
          photo_url: string | null
          profile_image: string | null
          slug: string | null
          social_handle: string | null
          social_url: string | null
          specializations: string[] | null
          teaching_philosophy: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          achievements?: string | null
          belt_rank?: string | null
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          id?: string | null
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name?: string | null
          order?: number | null
          photo_focus_x?: number | null
          photo_focus_y?: number | null
          photo_url?: string | null
          profile_image?: string | null
          slug?: string | null
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          achievements?: string | null
          belt_rank?: string | null
          bio?: string | null
          certifications?: string[] | null
          created_at?: string | null
          credentials?: string | null
          experience_years?: number | null
          full_bio?: string | null
          full_name?: string | null
          id?: string | null
          is_active?: boolean | null
          lineage_chain?: Json | null
          metrics_competition_medals?: number | null
          metrics_promoted_students?: number | null
          metrics_years_teaching?: number | null
          name?: string | null
          order?: number | null
          photo_focus_x?: number | null
          photo_focus_y?: number | null
          photo_url?: string | null
          profile_image?: string | null
          slug?: string | null
          social_handle?: string | null
          social_url?: string | null
          specializations?: string[] | null
          teaching_philosophy?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      public_user_profiles: {
        Row: {
          belt_rank: string | null
          bio: string | null
          created_at: string | null
          full_name: string | null
          id: string | null
          profile_photo_url: string | null
        }
        Insert: {
          belt_rank?: string | null
          bio?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          profile_photo_url?: string | null
        }
        Update: {
          belt_rank?: string | null
          bio?: string | null
          created_at?: string | null
          full_name?: string | null
          id?: string | null
          profile_photo_url?: string | null
        }
        Relationships: []
      }
      rls_security_policies: {
        Row: {
          authorization: string | null
          implementation: string | null
          operation: string | null
          rationale: string | null
          table_name: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      activity_category_admin_paths: {
        Args: { p_category: string; p_entity_type: string }
        Returns: string[]
      }
      activity_log_account_or_null: {
        Args: { p_value: string }
        Returns: string
      }
      activity_log_actors: {
        Args: { p_ids: string[] }
        Returns: {
          full_name: string
          id: string
          role: string
        }[]
      }
      activity_log_category: {
        Args: { p_action: string; p_entity_type: string; p_message: string }
        Returns: string
      }
      activity_log_changes: {
        Args: { p_after: Json; p_before: Json }
        Returns: Json
      }
      activity_log_idr: { Args: { p_amount: number }; Returns: string }
      activity_log_session_date: { Args: { p_date: string }; Returns: string }
      activity_log_short_lived_actions: { Args: never; Returns: string[] }
      accept_membership_terms: { Args: never; Returns: string }
      account_membership_status: {
        Args: { p_account_id: string }
        Returns: string
      }
      add_child_as_guardian: {
        Args: {
          p_consent_types?: string[]
          p_date_of_birth: string
          p_full_name: string
          p_gender?: string
          p_policy_version?: string
          p_relationship_type?: string
        }
        Returns: string
      }
      add_session_photos: {
        Args: {
          p_caption?: string
          p_paths: string[]
          p_schedule_id: string
          p_session_date: string
        }
        Returns: number
      }
      admin_add_child: {
        Args: {
          p_consent_types?: string[]
          p_date_of_birth: string
          p_full_name: string
          p_gender?: string
          p_guardian_account_id?: string
          p_policy_version?: string
          p_relationship_type?: string
        }
        Returns: string
      }
      admin_add_competition_entry: {
        Args: {
          p_competition_id: string
          p_division_id: string
          p_member_id: string
        }
        Returns: string
      }
      admin_book_sessions: {
        Args: {
          p_capacity_override?: boolean
          p_member_ids?: string[]
          p_schedule_id: string
          p_start_date: string
          p_user_ids?: string[]
          p_week_count: number
        }
        Returns: Json
      }
      admin_booking_refusal: {
        Args: {
          p_booking_date: string
          p_member_id: string
          p_schedule_id: string
          p_user_id: string
        }
        Returns: string
      }
      admin_cancel_bookings: {
        Args: {
          p_booking_ids: string[]
          p_kind?: string
          p_note?: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: string[]
      }
      admin_coach_check_in: {
        Args: {
          p_coach_id: string
          p_schedule_id: string
          p_session_date: string
        }
        Returns: Json
      }
      admin_coach_check_out: {
        Args: { p_attendance_id: string }
        Returns: Json
      }
      admin_competition_entries: {
        Args: { p_competition_id?: string; p_member_id?: string }
        Returns: {
          account_id: string
          city: string
          competition_approval: string
          competition_id: string
          competition_name: string
          competition_origin: string
          confirmed_at: string
          created_at: string
          decline_reason: string
          division_approval: string
          division_id: string
          division_label: string
          ends_on: string
          entry_id: string
          full_name: string
          is_child: boolean
          is_coach: boolean
          level: string
          member_id: string
          organiser: string
          proof_path: string
          proof_url: string
          result: string
          result_confirmed_at: string
          result_status: string
          starts_on: string
          status: string
        }[]
      }
      admin_correct_belt: {
        Args: {
          p_belt_rank: string
          p_belt_stripes: number
          p_member_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      admin_convert_child_to_account: {
        Args: { p_account_id: string; p_member_id: string }
        Returns: undefined
      }
      admin_create_news_draft: { Args: { p_key: string }; Returns: Json }
      admin_decide_competition_entry: {
        Args: { p_decision: string; p_entry_id: string; p_reason?: string }
        Returns: undefined
      }
      admin_decide_guardian_link: {
        Args: { p_reason?: string; p_relationship_id: string; p_status: string }
        Returns: undefined
      }
      admin_delete_class: {
        Args: {
          p_class_id: string
          p_note?: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: number
      }
      admin_delete_coach: { Args: { p_coach_id: string }; Returns: Json }
      admin_delete_competition: { Args: { p_id: string }; Returns: undefined }
      admin_delete_competition_division: {
        Args: { p_id: string }
        Returns: undefined
      }
      admin_delete_news_item: { Args: { p_id: string }; Returns: undefined }
      admin_dismiss_news_draft: { Args: { p_key: string }; Returns: undefined }
      admin_delete_schedule_slots: {
        Args: {
          p_ids: string[]
          p_note?: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: number
      }
      admin_grant_member_membership: {
        Args: { p_member_id: string; p_plan_id: string; p_start_date?: string }
        Returns: string
      }
      admin_member_attention: {
        Args: never
        Returns: {
          account_ids: string[]
          created_at: string
          item_id: string
          kind: string
          member_id: string
          summary: string
        }[]
      }
      admin_member_day_activity: {
        Args: { p_date: string; p_member_id: string; p_user_id: string }
        Returns: {
          detail: Json
          happened_at: string
          kind: string
        }[]
      }
      admin_minor_accounts: {
        Args: never
        Returns: {
          age: number
          date_of_birth: string
          email: string
          full_name: string
          has_guardian: boolean
          id: string
        }[]
      }
      admin_news_attention: {
        Args: never
        Returns: {
          competition_id: string
          detail: string
          division_id: string
          entry_id: string
          item_id: string
          kind: string
          member_id: string
          since: string
          title: string
        }[]
      }
      admin_news_draft_suggestions: {
        Args: never
        Returns: {
          detail: string
          draft_kind: string
          source_date: string
          source_key: string
          title: string
        }[]
      }
      admin_news_drafts_made: {
        Args: never
        Returns: {
          item_id: string
          source_key: string
          status: string
        }[]
      }
      admin_news_tag_candidates: {
        Args: never
        Returns: {
          full_name: string
          is_child: boolean
          is_coach: boolean
          member_id: string
          refusal: string
        }[]
      }
      admin_promote_account_belt: {
        Args: {
          p_belt_rank: string
          p_belt_stripes: number
          p_from_belt: string
          p_from_stripes: number
          p_notes?: string
          p_promotion_date?: string
          p_user_id: string
        }
        Returns: undefined
      }
      admin_record_payment: {
        Args: {
          p_amount: number
          p_beneficiary_member_id: string
          p_invoice_id?: string
          p_notes?: string
          p_paid_at: string
          p_payment_method: string
          p_plan_id: string
          p_proof_url: string
          p_start_date: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_remove_competition_entry: {
        Args: { p_entry_id: string }
        Returns: undefined
      }
      admin_resend_booking_confirmation: {
        Args: { p_booking_id: string }
        Returns: undefined
      }
      admin_restore_tables: { Args: { p_tables: Json }; Returns: Json }
      admin_review_competition: {
        Args: { p_action: string; p_id: string; p_merge_into?: string }
        Returns: undefined
      }
      admin_review_competition_division: {
        Args: { p_action: string; p_id: string; p_merge_into?: string }
        Returns: undefined
      }
      admin_save_competition: {
        Args: { p_id: string; p_values: Json }
        Returns: string
      }
      admin_save_competition_division: {
        Args: { p_competition_id: string; p_id: string; p_values: Json }
        Returns: string
      }
      admin_save_competition_item: {
        Args: { p_competition: Json; p_item: Json; p_item_id: string }
        Returns: string
      }
      admin_save_news_item: {
        Args: { p_id: string; p_item: Json }
        Returns: string
      }
      admin_send_class_reminder: {
        Args: { p_date: string; p_schedule_id: string }
        Returns: number
      }
      admin_set_booking_status: {
        Args: {
          p_booking_ids: string[]
          p_note?: string
          p_only_from?: string
          p_status: string
        }
        Returns: string[]
      }
      admin_set_competition_result: {
        Args: {
          p_entry_id: string
          p_proof_path?: string
          p_proof_url?: string
          p_result: string
        }
        Returns: undefined
      }
      admin_set_member_belt: {
        Args: {
          p_belt_rank: string
          p_belt_stripes?: number
          p_member_id: string
          p_notes?: string
          p_promotion_date?: string
        }
        Returns: undefined
      }
      admin_set_news_item_status: {
        Args: { p_id: string; p_publish_at?: string; p_status: string }
        Returns: undefined
      }
      admin_shop_order_notes: {
        Args: never
        Returns: {
          admin_notes: string
          order_id: string
        }[]
      }
      admin_verify_belt: {
        Args: {
          p_member_id: string
          p_user_id: string
        }
        Returns: undefined
      }
      admin_why_cant_book: {
        Args: {
          p_booking_date: string
          p_schedule_id: string
          p_user_id: string
        }
        Returns: {
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      admin_why_cant_book_child: {
        Args: {
          p_booking_date: string
          p_member_id: string
          p_schedule_id: string
        }
        Returns: {
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      admin_why_cant_check_in: {
        Args: {
          p_booking_date: string
          p_member_id: string
          p_schedule_id: string
          p_user_id: string
        }
        Returns: {
          detail: string
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      admin_why_no_notifications: {
        Args: { p_member_id: string; p_user_id: string }
        Returns: {
          detail: string
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      announce_new_member: { Args: { p_user_id: string }; Returns: undefined }
      apply_member_details: {
        Args: { p_details: Json; p_member_id: string }
        Returns: undefined
      }
      approve_package_request: {
        Args: {
          p_amount?: number
          p_notes?: string
          p_plan_id?: string
          p_request_id: string
          p_start_date?: string
        }
        Returns: string
      }
      are_friends: { Args: { p_a: string; p_b: string }; Returns: boolean }
      belt_base_color: { Args: { p_belt: string }; Returns: string }
      belt_color_key: { Args: { p_belt: string }; Returns: string }
      belt_display_label: {
        Args: { p_belt: string; p_stripes: number }
        Returns: string
      }
      belt_fit_refusal: {
        Args: {
          p_belt: string
          p_dob: string
          p_is_child?: boolean
          p_name?: string
          p_on?: string
        }
        Returns: string
      }
      belt_name: { Args: { p_belt: string }; Returns: string }
      belt_rank_position: { Args: { p_belt: string }; Returns: number }
      buy_visit_pass: {
        Args: { p_beneficiary_member_id?: string; p_plan_id: string }
        Returns: string
      }
      booking_class_fit_problem: {
        Args: {
          p_class_id: string
          p_date: string
          p_member_id: string
          p_user_id: string
        }
        Returns: string
      }
      booking_cancel_kind_label: { Args: { p_kind: string }; Returns: string }
      booking_cancel_reasons_log_text: {
        Args: { p_rows: Json }
        Returns: string
      }
      booking_daily_pass_used: {
        Args: { p_member_id: string; p_schedule_id: string; p_user_id: string }
        Returns: boolean
      }
      booking_package_excludes_class:
        | {
            Args: { p_class_id: string; p_member_id: string; p_user_id: string }
            Returns: boolean
          }
        | {
            Args: {
              p_booking_date: string
              p_class_id: string
              p_member_id: string
              p_user_id: string
            }
            Returns: boolean
          }
      booking_person: {
        Args: { p_member_id: string; p_user_id: string }
        Returns: string
      }
      booking_session_window: {
        Args: {
          p_booking_date: string
          p_schedule_id: string
          p_time_snapshot: string
        }
        Returns: {
          ends_at: string
          starts_at: string
        }[]
      }
      booking_snapshot_values: {
        Args: {
          p_booking_date: string
          p_class_id: string
          p_schedule_id: string
        }
        Returns: {
          snap_class_time: string
          snap_coach_name: string
          snap_training_format: string
        }[]
      }
      booking_trial_used_up: {
        Args: {
          p_booking_date: string
          p_member_id: string
          p_schedule_id: string
          p_user_id: string
        }
        Returns: boolean
      }
      booking_write_is_privileged: { Args: never; Returns: boolean }
      can_book_class_category: {
        Args: { _class_id: string; _user_id: string }
        Returns: boolean
      }
      can_join_competitions: { Args: { p_user_id: string }; Returns: boolean }
      can_manage_member: { Args: { p_member_id: string }; Returns: boolean }
      can_read_waiver_signature_image: {
        Args: { p_name: string }
        Returns: boolean
      }
      can_view_session_photos: {
        Args: { p_date: string; p_schedule_id: string; p_uploaded_by: string }
        Returns: boolean
      }
      can_write_admin_table: {
        Args: { p_table: string; p_user_id: string }
        Returns: boolean
      }
      cancel_package_request: {
        Args: {
          p_note?: string
          p_reason?: string
          p_reason_id?: string
          p_request_id: string
        }
        Returns: undefined
      }
      cancel_payment_invoice: {
        Args: {
          p_invoice_id: string
          p_note?: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: undefined
      }
      cancel_reason_with_note: {
        Args: { p_note: string; p_reason: string }
        Returns: string
      }
      cancel_reasons_log_subject: {
        Args: { p_context: string }
        Returns: string
      }
      cancel_session_bookings: {
        Args: {
          p_actor?: string
          p_class_name: string
          p_dates: string[]
          p_note?: string
          p_reason?: string
          p_schedule_id: string
        }
        Returns: number
      }
      cancel_session_date: {
        Args: {
          p_date: string
          p_note?: string
          p_override_id?: string
          p_reason?: string
          p_reason_id?: string
          p_schedule_id: string
        }
        Returns: number
      }
      cancel_shop_order: {
        Args: {
          p_note?: string
          p_order_id: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: undefined
      }
      check_and_increment_rate_limit: {
        Args: {
          p_key: string
          p_max_requests: number
          p_window_seconds: number
        }
        Returns: boolean
      }
      child_lacks_verified_guardian: {
        Args: { p_member_id: string }
        Returns: boolean
      }
      class_audience_phrase: {
        Args: { p_gender: string; p_max: number; p_min: number }
        Returns: string
      }
      class_capacity_limits_enabled: { Args: never; Returns: boolean }
      class_log_value: {
        Args: { p_key: string; p_side: string; p_value: Json }
        Returns: Json
      }
      coach_check_in: {
        Args: {
          p_photo_path?: string
          p_schedule_id: string
          p_session_date: string
        }
        Returns: Json
      }
      coach_check_out: { Args: { p_attendance_id: string }; Returns: Json }
      coach_deletion_blockers: { Args: { p_coach_id: string }; Returns: Json }
      coach_history_counts: {
        Args: { p_coach_id: string; p_user_id: string }
        Returns: Json
      }
      coach_profile_field_label: { Args: { p_key: string }; Returns: string }
      coach_profile_log_value: {
        Args: { p_key: string; p_side: string; p_value: Json }
        Returns: Json
      }
      coach_session_participants: {
        Args: { p_date: string; p_schedule_id: string }
        Returns: {
          belt_rank: string
          belt_stripes: number
          is_child: boolean
          media_opt_out: boolean
          medical_notes: string
          member_id: string
          member_name: string
          pass_type: string
          support_notes: string
        }[]
      }
      coach_session_roster: {
        Args: { p_date: string; p_schedule_id: string }
        Returns: {
          belt_rank: string
          belt_stripes: number
          is_child: boolean
          member_name: string
          pass_type: string
        }[]
      }
      coach_session_window: {
        Args: {
          p_coach_id: string
          p_schedule_id: string
          p_self: boolean
          p_session_date: string
        }
        Returns: Record<string, unknown>
      }
      coach_teaches_session: {
        Args: { p_coach_id: string; p_date: string; p_schedule_id: string }
        Returns: boolean
      }
      competition_athlete_count: {
        Args: { p_competition_id: string }
        Returns: number
      }
      competition_division_label: {
        Args: {
          p_age_group: string
          p_belt: string
          p_format: string
          p_weight_class: string
        }
        Returns: string
      }
      competition_proof_ref: {
        Args: { p_path: string; p_staff: boolean }
        Returns: string
      }
      competition_result_label: { Args: { p_result: string }; Returns: string }
      complete_child_registration: {
        Args: { p_accept_terms: boolean; p_details: Json; p_member_id: string }
        Returns: undefined
      }
      complete_registration: {
        Args: { p_plan_id?: string; p_program?: string }
        Returns: Json
      }
      count_cancellable_schedule_bookings: {
        Args: { p_schedule_ids: string[] }
        Returns: number
      }
      count_cancellable_session_bookings: {
        Args: { p_dates: string[]; p_schedule_id: string }
        Returns: number
      }
      count_words: {
        Args: { p_count: number; p_word: string }
        Returns: string
      }
      create_payment_invoice: {
        Args: {
          p_amount: number
          p_beneficiary_member_id: string
          p_notes?: string
          p_plan_id: string
          p_start_date: string
          p_user_id: string
        }
        Returns: string
      }
      current_coach_id: { Args: never; Returns: string }
      current_terms_version: { Args: never; Returns: string }
      decline_package_request: {
        Args: { p_reason: string; p_request_id: string }
        Returns: undefined
      }
      deny_invoice_payment: {
        Args: {
          p_note?: string
          p_payment_id: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: undefined
      }
      deny_shop_order_payment: {
        Args: {
          p_note?: string
          p_order_id: string
          p_reason?: string
          p_reason_id?: string
        }
        Returns: undefined
      }
      edge_function_url: { Args: { p_name: string }; Returns: string }
      effective_class_capacity: {
        Args: { p_capacity: number }
        Returns: number
      }
      expire_past_memberships: { Args: never; Returns: undefined }
      expire_shop_orders: { Args: never; Returns: number }
      extend_shop_order: {
        Args: { p_days: number; p_order_id: string }
        Returns: string
      }
      fn_notify_all_admins: {
        Args: { p_message: string; p_title: string }
        Returns: undefined
      }
      fn_notify_expiring_memberships: { Args: never; Returns: number }
      fn_training_format_from_class_type: {
        Args: { p: string }
        Returns: string
      }
      get_class_bookers: {
        Args: { p_booking_date: string; p_class_id: string }
        Returns: {
          belt_rank: string
          belt_stripes: number
          is_coach: boolean
          profile_photo_url: string
          user_full_name: string
          user_id: string
        }[]
      }
      get_class_report_metrics: {
        Args: { date_from?: string; date_to?: string }
        Returns: Json
      }
      get_coach_account_ids: { Args: never; Returns: string[] }
      get_coach_attendance_metrics: {
        Args: { p_from?: string; p_to?: string }
        Returns: Json
      }
      get_coach_breakdown_metrics: {
        Args: { date_from?: string; date_to?: string }
        Returns: Json
      }
      get_friend_training: {
        Args: { p_user_ids: string[] }
        Returns: {
          booking_date: string
          class_name: string
          user_id: string
        }[]
      }
      get_member_family: { Args: { p_member_id: string }; Returns: Json }
      get_member_featured_news: { Args: { p_member_id: string }; Returns: Json }
      get_members_report_metrics: {
        Args: { date_from?: string; date_to?: string }
        Returns: Json
      }
      get_my_competition_entries: {
        Args: never
        Returns: {
          athlete_name: string
          city: string
          competition_approval: string
          competition_id: string
          competition_name: string
          decline_reason: string
          division_id: string
          division_label: string
          ends_on: string
          entry_id: string
          member_id: string
          proof_path: string
          proof_url: string
          result: string
          result_status: string
          starts_on: string
          status: string
        }[]
      }
      get_my_family: { Args: never; Returns: Json }
      get_portal_announcements: {
        Args: never
        Returns: {
          bar_label: string
          bar_order: number
          id: string
          is_important: boolean
          kind: string
          publish_at: string
          slug: string
          special_class_id: string
          summary: string
          title: string
        }[]
      }
      get_portal_competition: {
        Args: { p_competition_id: string }
        Returns: Json
      }
      get_portal_competitions: {
        Args: { p_limit?: number; p_search?: string }
        Returns: Json
      }
      get_portal_news: {
        Args: {
          p_kind?: string
          p_limit?: number
          p_offset?: number
          p_when?: string
        }
        Returns: Json
      }
      get_portal_news_item: { Args: { p_slug: string }; Returns: Json }
      get_profile_visibility: {
        Args: { p_user_id: string }
        Returns: {
          accepts_requests: boolean
          achievements: boolean
          belt: boolean
          history: boolean
          is_friend: boolean
          photo: boolean
          stats: boolean
        }[]
      }
      get_public_announcements: {
        Args: never
        Returns: {
          bar_label: string
          bar_order: number
          id: string
          is_important: boolean
          kind: string
          publish_at: string
          slug: string
          special_class_id: string
          summary: string
          title: string
        }[]
      }
      get_public_news: {
        Args: {
          p_kind?: string
          p_limit?: number
          p_offset?: number
          p_when?: string
        }
        Returns: Json
      }
      get_public_news_item: { Args: { p_slug: string }; Returns: Json }
      get_public_profiles: {
        Args: {
          p_exclude?: string
          p_ids?: string[]
          p_limit?: number
          p_members_only?: boolean
          p_search?: string
        }
        Returns: {
          belt_rank: string
          belt_stripes: number
          bio: string
          created_at: string
          full_name: string
          id: string
          profile_photo_url: string
        }[]
      }
      get_revenue_report_metrics: {
        Args: { bucket?: string; date_from?: string; date_to?: string }
        Returns: Json
      }
      get_schedule_booking_counts: {
        Args: { p_from: string }
        Returns: {
          booked_count: number
          booking_date: string
          class_id: string
          schedule_id: string
        }[]
      }
      get_session_bookers: {
        Args: { p_booking_date: string; p_schedule_id: string }
        Returns: {
          belt_rank: string
          belt_stripes: number
          is_child: boolean
          is_coach: boolean
          member_id: string
          profile_photo_url: string
          user_full_name: string
          user_id: string
        }[]
      }
      get_staff_account_ids: { Args: never; Returns: string[] }
      grant_admin: { Args: { p_email: string }; Returns: undefined }
      guest_coach_key: { Args: { p_name: string }; Returns: string }
      guardian_link_reject_impact: {
        Args: { p_relationship_id: string }
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      incomplete_registrations: {
        Args: never
        Returns: {
          created_at: string
          signup_for: string
          user_id: string
        }[]
      }
      insert_package_request: {
        Args: {
          p_child: string
          p_note: string
          p_plan_id: string
          p_program: string
          p_source: string
          p_user_id: string
        }
        Returns: string
      }
      invoice_apply_membership: {
        Args: { p_actor: string; p_invoice_id: string }
        Returns: {
          created: boolean
          end_date: string
          is_daily: boolean
          membership_id: string
        }[]
      }
      invoice_for_member_suffix: {
        Args: { p_beneficiary_member_id: string }
        Returns: string
      }
      invoice_log_details: {
        Args: {
          p_action: string
          p_from_status: string
          p_inv: Database["public"]["Tables"]["payment_invoices"]["Row"]
          p_payment_id: string
        }
        Returns: Json
      }
      invoice_log_status: { Args: { p_action: string }; Returns: string }
      invoice_notify_member: {
        Args: {
          p_email?: boolean
          p_key: string
          p_link: string
          p_user_id: string
          p_vars: Json
        }
        Returns: undefined
      }
      invoice_record_registration: {
        Args: {
          p_invoice_id: string
          p_is_daily: boolean
          p_payment_id: string
        }
        Returns: undefined
      }
      invoice_status_label: { Args: { p_status: string }; Returns: string }
      invoice_validate_target: {
        Args: { p_beneficiary_member_id: string; p_user_id: string }
        Returns: string
      }
      is_active_coach: { Args: { p_user_id: string }; Returns: boolean }
      is_admin_account: { Args: { p_user_id: string }; Returns: boolean }
      is_automation_enabled: {
        Args: { automation_key: string }
        Returns: boolean
      }
      is_coach_provisioned_account: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      is_email_registered: { Args: { p_email: string }; Returns: boolean }
      is_member_account: { Args: { p_user: string }; Returns: boolean }
      is_open_session: { Args: { p_schedule_id: string }; Returns: boolean }
      is_self_registered_account: {
        Args: { p_user_id: string }
        Returns: boolean
      }
      is_training_ready: { Args: { p_member_id: string }; Returns: boolean }
      jakarta_today: { Args: never; Returns: string }
      log_app_failure: {
        Args: {
          p_detail: string
          p_kind: string
          p_path: string
          p_reason: string
          p_surface: string
          p_what: string
        }
        Returns: string
      }
      log_ask_unanswered: {
        Args: { p_page_path: string; p_question: string }
        Returns: undefined
      }
      log_auth_event: {
        Args: { p_action: string; p_method: string }
        Returns: undefined
      }
      log_coach_attendance_event: {
        Args: {
          p_kind: string
          p_row: Database["public"]["Tables"]["coach_session_attendance"]["Row"]
        }
        Returns: undefined
      }
      log_invoice_step: {
        Args: {
          p_action: string
          p_actor: string
          p_at: string
          p_from_status: string
          p_inv: Database["public"]["Tables"]["payment_invoices"]["Row"]
          p_payment_id: string
        }
        Returns: undefined
      }
      log_membership_expired_notice: {
        Args: {
          p_at?: string
          p_membership_id: string
          p_recipients?: string[]
          p_skipped: boolean
        }
        Returns: undefined
      }
      log_moderator_access_denied: {
        Args: { p_path: string }
        Returns: undefined
      }
      log_registration_completed: {
        Args: { p_at?: string; p_package?: string; p_user_id: string }
        Returns: undefined
      }
      log_session_photo_event: {
        Args: {
          p_about: string
          p_actor?: string
          p_at?: string
          p_class: string
          p_count: number
          p_entity_id?: string
          p_kind: string
          p_schedule_id: string
          p_session_date: string
        }
        Returns: undefined
      }
      log_special_class_change: {
        Args: {
          p_after: Database["public"]["Tables"]["special_classes"]["Row"]
          p_after_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
          p_before: Database["public"]["Tables"]["special_classes"]["Row"]
          p_before_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
        }
        Returns: undefined
      }
      mark_app_failure_recovered: { Args: { p_id: string }; Returns: boolean }
      mark_shop_order_picked_up: {
        Args: { p_order_id: string; p_paid_method?: string }
        Returns: undefined
      }
      mark_shop_order_ready: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      member_add_competition: { Args: { p_values: Json }; Returns: string }
      member_agreements: {
        Args: { p_member_id?: string }
        Returns: {
          consent_type: string
          granted_at: string
          policy_version: string
          withdrawn_at: string
        }[]
      }
      member_attended_count: { Args: { p_member_id: string }; Returns: number }
      member_book_session: {
        Args: {
          p_booking_date: string
          p_member_id?: string
          p_schedule_id: string
        }
        Returns: string
      }
      member_booking_rule_checks: {
        Args: {
          p_booking_date: string
          p_coach_self: boolean
          p_member_id: string
          p_schedule_id: string
          p_user_id: string
        }
        Returns: {
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      member_check_in_rule_checks: {
        Args: {
          p_at?: string
          p_booking_date: string
          p_schedule_id: string
          p_time_snapshot: string
        }
        Returns: {
          message: string
          rule: string
          rule_order: number
          status: string
        }[]
      }
      member_claim_competition_entries: {
        Args: {
          p_competition_id: string
          p_division_ids?: string[]
          p_member_id: string
          p_new_division?: Json
        }
        Returns: number
      }
      member_media_opt_out: { Args: { p_member_id: string }; Returns: boolean }
      member_photo_consent_ok: {
        Args: { p_member_id: string }
        Returns: boolean
      }
      member_recipient_accounts: {
        Args: { p_member_id: string }
        Returns: {
          account_id: string
        }[]
      }
      member_self_account: { Args: { p_member_id: string }; Returns: string }
      member_set_competition_result: {
        Args: {
          p_entry_id: string
          p_proof_path?: string
          p_proof_url?: string
          p_result: string
        }
        Returns: undefined
      }
      member_training_status: { Args: { p_member_id: string }; Returns: Json }
      member_unstarted_booking_ids: {
        Args: { p_member_id: string }
        Returns: string[]
      }
      member_withdraw_competition_entry: {
        Args: { p_entry_id: string }
        Returns: undefined
      }
      members_awaiting_payment: {
        Args: never
        Returns: {
          created_at: string
          member_id: string
          plan_name: string
          source: string
          status: string
          user_id: string
        }[]
      }
      membership_has_successor: {
        Args: { p_membership_id: string }
        Returns: boolean
      }
      moderator_can_read_activity: {
        Args: { p_category: string; p_entity_type: string; p_user_id: string }
        Returns: boolean
      }
      moderator_can_write: {
        Args: { p_table: string; p_user_id: string }
        Returns: boolean
      }
      moderator_holds_admin_path: {
        Args: { p_path: string; p_user_id: string }
        Returns: boolean
      }
      monthly_recap_figures: {
        Args: { p_from: string; p_to: string }
        Returns: Json
      }
      my_self_member_id: { Args: never; Returns: string }
      my_training_waiver: { Args: never; Returns: string }
      news_bar: {
        Args: { p_portal: boolean }
        Returns: {
          bar_label: string
          bar_order: number
          id: string
          is_important: boolean
          kind: string
          publish_at: string
          slug: string
          special_class_id: string
          summary: string
          title: string
        }[]
      }
      news_belt_label: { Args: { p_belt: string }; Returns: string }
      news_bulk_on: { Args: never; Returns: boolean }
      news_clean_url: { Args: { p_url: string }; Returns: string }
      news_dispatch_item: { Args: { p_item_id: string }; Returns: number }
      news_date_label: { Args: { p_from: string; p_to: string }; Returns: string }
      news_draft_candidates: {
        Args: never
        Returns: {
          detail: string
          draft_kind: string
          source_date: string
          source_key: string
          title: string
        }[]
      }
      news_draft_coach: { Args: { p_coach_id: string }; Returns: Json }
      news_draft_key_ok: { Args: { p_key: string }; Returns: boolean }
      news_draft_month: { Args: { p_month: string }; Returns: Json }
      news_draft_person_ok: { Args: { p_member_id: string }; Returns: boolean }
      news_draft_promotions: { Args: { p_date: string }; Returns: Json }
      news_draft_recap: { Args: { p_special_id: string }; Returns: Json }
      news_draft_results: { Args: { p_competition_id: string }; Returns: Json }
      news_html_escape: { Args: { p_text: string }; Returns: string }
      news_html_paragraphs: { Args: { p_text: string }; Returns: string }
      news_entry_target_refusal: {
        Args: { p_competition_id: string; p_division_id: string }
        Returns: string
      }
      news_is_live: {
        Args: { p_publish_at: string; p_status: string }
        Returns: boolean
      }
      news_item_consent_blocker: {
        Args: { p_item_id: string }
        Returns: string
      }
      news_item_json: {
        Args: { p_detail: boolean; p_item_id: string; p_portal: boolean }
        Returns: Json
      }
      news_item_needs_sign_in: { Args: { p_slug: string }; Returns: boolean }
      news_kind_label: { Args: { p_kind: string }; Returns: string }
      news_list: {
        Args: {
          p_kind: string
          p_limit: number
          p_offset: number
          p_portal: boolean
          p_when: string
        }
        Returns: Json
      }
      news_log: {
        Args: {
          p_action: string
          p_details: Json
          p_entity_id: string
          p_entity_type: string
          p_user_id: string
        }
        Returns: undefined
      }
      news_member_is_child: { Args: { p_member_id: string }; Returns: boolean }
      news_member_recipients: {
        Args: never
        Returns: {
          user_id: string
        }[]
      }
      news_month_stats: { Args: { p_month: string }; Returns: Json }
      news_move_division_entries: {
        Args: { p_from: string; p_to: string }
        Returns: undefined
      }
      news_name_visible: {
        Args: { p_member_id: string; p_viewer: string }
        Returns: boolean
      }
      news_notify_entry: {
        Args: { p_entry_id: string; p_key: string }
        Returns: number
      }
      news_notify_staff_claim: {
        Args: { p_claim: string; p_competition_id: string }
        Returns: undefined
      }
      news_promotion_member: { Args: { p_member_id: string; p_user_id: string }; Returns: string }
      news_public_name: { Args: { p_member_id: string }; Returns: string }
      news_slug_base: { Args: { p_text: string }; Returns: string }
      news_special_class_photos: { Args: { p_special_id: string }; Returns: { image_url: string }[] }
      news_tag_refusal: { Args: { p_member_id: string }; Returns: string }
      notification_category_for: { Args: { p_title: string }; Returns: string }
      notification_default_link: {
        Args: { p_message: string; p_title: string; p_user_id: string }
        Returns: string
      }
      notification_pref_on: {
        Args: { p_category: string; p_user: string }
        Returns: boolean
      }
      notify_membership_ended: {
        Args: { p_key: string; p_membership_id: string }
        Returns: number
      }
      notify_schedule_staff: {
        Args: {
          p_actor: string
          p_link: string
          p_message: string
          p_title: string
        }
        Returns: undefined
      }
      notify_unprocessed_check_ins: { Args: never; Returns: number }
      package_request_context: {
        Args: { p_ids: string[] }
        Returns: {
          beneficiary_dob: string
          guardian_link_id: string
          guardian_status: string
          request_id: string
        }[]
      }
      past_data_freeze_from: { Args: never; Returns: string }
      payment_child_beneficiaries: {
        Args: { p_payment_ids: string[] }
        Returns: {
          member_id: string
          member_name: string
          payment_id: string
        }[]
      }
      phone_key: { Args: { p_phone: string }; Returns: string }
      pick_cancel_reason: {
        Args: {
          p_context: string
          p_note: string
          p_reason: string
          p_reason_id: string
        }
        Returns: {
          note: string
          reason: string
        }[]
      }
      place_shop_order: {
        Args: { p_checkout_method: string; p_lines: Json }
        Returns: string
      }
      plan_audience_problem: {
        Args: { p_child: string; p_plan_id: string; p_user_id: string }
        Returns: string
      }
      privacy_allows: {
        Args: { p_item: string; p_owner: string; p_viewer: string }
        Returns: boolean
      }
      privacy_setting: {
        Args: { p_item: string; p_user: string }
        Returns: string
      }
      profile_answer_key: { Args: { p_value: string }; Returns: string }
      profile_area: { Args: { p_value: string }; Returns: string }
      profile_number: {
        Args: { p_max: number; p_min: number; p_value: string }
        Returns: number
      }
      profile_program: { Args: { p_value: string }; Returns: string }
      profile_referral: { Args: { p_value: string }; Returns: string }
      profile_referral_channels: {
        Args: never
        Returns: {
          aliases: string[]
          channel: string
          ord: number
        }[]
      }
      profile_referral_value: {
        Args: { p_channel: string; p_detail: string }
        Returns: string
      }
      profile_residence_areas: {
        Args: never
        Returns: {
          aliases: string[]
          area: string
          ord: number
        }[]
      }
      profile_text: {
        Args: { p_max: number; p_value: string }
        Returns: string
      }
      publish_due_news_items: { Args: never; Returns: number }
      publish_session_photos: {
        Args: {
          p_category?: string
          p_ids: string[]
          p_title: string
          p_urls: string[]
        }
        Returns: number
      }
      purge_closed_partnership_inquiries: { Args: never; Returns: number }
      purge_old_activity_logs: { Args: never; Returns: number }
      purge_old_app_failures: { Args: never; Returns: number }
      purge_old_ask_unanswered_questions: { Args: never; Returns: number }
      purge_old_notifications: { Args: never; Returns: number }
      queue_monthly_recap_email: { Args: never; Returns: undefined }
      read_past_session_notifications: { Args: never; Returns: number }
      record_membership_agreement: {
        Args: {
          p_account_id: string
          p_member_id: string
          p_method: string
          p_version: string
        }
        Returns: string
      }
      record_shop_desk_sale: {
        Args: {
          p_lines: Json
          p_note?: string
          p_paid_method: string
          p_user_id: string
          p_walk_in_name: string
        }
        Returns: string
      }
      record_waiver_signatures: {
        Args: {
          p_assisted_by: string
          p_kind: string
          p_member_ids: string[]
          p_signature: string
          p_signer: string
          p_signer_name: string
          p_text_hash: string
          p_user_agent: string
        }
        Returns: Json
      }
      refresh_unstarted_booking_snapshots: {
        Args: {
          p_booking_date: string
          p_previous_start: string
          p_schedule_id: string
        }
        Returns: number
      }
      register_push_subscription: {
        Args: { p_subscription_id: string }
        Returns: undefined
      }
      registration_unsigned_members: {
        Args: { p_account_id: string }
        Returns: {
          member_id: string
        }[]
      }
      remove_session_photo: { Args: { p_id: string }; Returns: undefined }
      render_automation: {
        Args: { p_key: string; p_vars?: Json }
        Returns: Json
      }
      request_client_ip: { Args: never; Returns: string }
      request_package: {
        Args: {
          p_beneficiary_member_id?: string
          p_note?: string
          p_plan_id?: string
          p_program?: string
        }
        Returns: string
      }
      request_shop_stock_notice: {
        Args: { p_variant_id: string }
        Returns: undefined
      }
      request_signup_child_package: {
        Args: { p_member_id: string; p_plan_id: string }
        Returns: Json
      }
      save_schedule_moves: {
        Args: { p_deletes?: Json; p_moves: Json }
        Returns: undefined
      }
      save_session_override: {
        Args: {
          p_added_override_id?: string
          p_dates: string[]
          p_move?: boolean
          p_note?: string
          p_reason?: string
          p_reason_id?: string
          p_replace?: Json
          p_schedule_id?: string
          p_session: Json
        }
        Returns: undefined
      }
      save_shop_product: {
        Args: {
          p_items: Json
          p_product: Json
          p_product_id: string
          p_variants: Json
        }
        Returns: string
      }
      save_special_class: {
        Args: {
          p_details?: Json
          p_id: string
          p_schedule_id: string
          p_session?: Json
          p_session_date: string
        }
        Returns: string
      }
      schedule_cancellable_booking_ids: {
        Args: { p_schedule_ids: string[] }
        Returns: string[]
      }
      schedule_log_class_name: {
        Args: { p_class_id: string }
        Returns: string
      }
      schedule_log_coaches: {
        Args: { p_coach_id: string; p_extra: string[] }
        Returns: string
      }
      schedule_log_field_label: {
        Args: { p_key: string }
        Returns: string
      }
      schedule_log_field_list: {
        Args: { p_changes: Json }
        Returns: string
      }
      schedule_log_gi: {
        Args: { p_class_id: string; p_format: string }
        Returns: string
      }
      schedule_log_is_undo: {
        Args: { p_changes: Json; p_date: string; p_schedule_id: string }
        Returns: boolean
      }
      schedule_log_override_state: {
        Args: {
          p_row: Database["public"]["Tables"]["schedule_overrides"]["Row"]
        }
        Returns: Json
      }
      schedule_log_quiet: { Args: never; Returns: boolean }
      schedule_log_session: {
        Args: {
          p_class_id: string
          p_coach_id: string
          p_end: string
          p_extra: string[]
          p_format: string
          p_start: string
        }
        Returns: Json
      }
      schedule_log_slot_name: {
        Args: {
          p_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
        }
        Returns: string
      }
      schedule_log_slot_state: {
        Args: {
          p_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
        }
        Returns: Json
      }
      schedule_log_special_state: {
        Args: {
          p_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
          p_special: Database["public"]["Tables"]["special_classes"]["Row"]
        }
        Returns: Json
      }
      schedule_log_time: {
        Args: { p_end: string; p_start: string }
        Returns: string
      }
      schedule_log_weekday: {
        Args: { p_dow: number }
        Returns: string
      }
      schedule_log_weekly_state: {
        Args: {
          p_slot: Database["public"]["Tables"]["class_schedule"]["Row"]
        }
        Returns: Json
      }
      send_class_reminders: { Args: never; Returns: number }
      send_due_session_notices: { Args: never; Returns: number }
      send_held_session_notice: {
        Args: { p_date: string; p_schedule_id: string }
        Returns: number
      }
      send_streak_reminders: { Args: never; Returns: number }
      send_training_belt_reminder: {
        Args: { p_key: string; p_member_id: string }
        Returns: number
      }
      send_training_belt_reminders: { Args: never; Returns: number }
      send_training_reminders: { Args: never; Returns: number }
      session_cancellable_booking_ids: {
        Args: { p_dates: string[]; p_schedule_id: string }
        Returns: string[]
      }
      session_notice_state: {
        Args: { p_date: string; p_schedule_id: string }
        Returns: {
          class_time: string
          coach_names: string
        }[]
      }
      set_dashboard_default_layout: {
        Args: { p_cards: Json }
        Returns: undefined
      }
      set_child_consent: {
        Args: { p_allow: boolean; p_member_id: string; p_type: string }
        Returns: undefined
      }
      set_media_consent: {
        Args: { p_allow: boolean; p_member_id: string }
        Returns: undefined
      }
      set_session_takeover: {
        Args: {
          p_date: string
          p_guest_name?: string
          p_remove?: boolean
          p_schedule_id: string
          p_session?: Json
        }
        Returns: string
      }
      settings_log_label: { Args: { p_key: string }; Returns: string }
      settings_log_value: { Args: { p_value: string }; Returns: Json }
      shop_add_order_lines: {
        Args: { p_lines: Json; p_order_id: string }
        Returns: number
      }
      shop_broadcast: {
        Args: { p_key: string; p_link: string; p_vars: Json }
        Returns: number
      }
      shop_can_buy: { Args: { p_user_id: string }; Returns: boolean }
      shop_next_order_number: { Args: never; Returns: string }
      shop_notify_low_stock: {
        Args: { p_left: number; p_variant_id: string }
        Returns: undefined
      }
      shop_notify_staff: {
        Args: {
          p_link: string
          p_message: string
          p_table: string
          p_title: string
        }
        Returns: undefined
      }
      shop_order_link: { Args: { p_order_id: string }; Returns: string }
      shop_price_now: {
        Args: { p_base: number; p_sale_ends_at: string; p_sale_percent: number }
        Returns: number
      }
      shop_release_stock: { Args: { p_order_id: string }; Returns: undefined }
      shop_take_stock: {
        Args: { p_qty: number; p_variant_id: string }
        Returns: undefined
      }
      shop_try_uuid: { Args: { p_value: string }; Returns: string }
      shop_variant_label: {
        Args: { p_colour: string; p_size: string }
        Returns: string
      }
      sign_training_waiver: {
        Args: {
          p_emergency_name?: string
          p_emergency_phone?: string
          p_full_name?: string
          p_medical_notes?: string
          p_phone?: string
        }
        Returns: string
      }
      sign_waiver: {
        Args: {
          p_kind: string
          p_member_ids: string[]
          p_signature: string
          p_signer_name: string
          p_text_hash: string
          p_user_agent?: string
        }
        Returns: Json
      }
      staff_actor_label: { Args: { p_actor: string }; Returns: string }
      staff_fill_training_details: {
        Args: { p_details: Json; p_member_id: string }
        Returns: undefined
      }
      staff_sign_waiver: {
        Args: {
          p_kind: string
          p_member_ids: string[]
          p_signature: string
          p_signer_account_id: string
          p_signer_name: string
          p_text_hash: string
          p_user_agent?: string
        }
        Returns: Json
      }
      staff_training_overview: {
        Args: never
        Returns: {
          account_id: string
          belt_missing: boolean
          items: string[]
          member_id: string
          ready: boolean
        }[]
      }
      submit_invoice_payment: {
        Args: {
          p_invoice_id: string
          p_notes?: string
          p_paid_at: string
          p_payment_method: string
          p_proof_path: string
          p_proof_url: string
        }
        Returns: string
      }
      submit_shop_order_proof: {
        Args: { p_order_id: string; p_proof_path: string }
        Returns: undefined
      }
      sync_special_class_announcement: {
        Args: { p_special_id: string }
        Returns: undefined
      }
      testimonial_insert_allowed: { Args: never; Returns: boolean }
      touch_managed_admin_last_login: { Args: never; Returns: undefined }
      training_belt_grace_classes: { Args: never; Returns: number }
      training_gap_message: { Args: { p_item: string }; Returns: string }
      training_gaps: {
        Args: { p_member_id: string }
        Returns: {
          blocking: boolean
          blocks_from: string
          item: string
          item_order: number
        }[]
      }
      training_gate_grace: { Args: never; Returns: string }
      training_gate_started_at: { Args: never; Returns: string }
      unregister_push_subscription: {
        Args: { p_subscription_id: string }
        Returns: undefined
      }
      upcoming_guest_specials: {
        Args: { p_name: string }
        Returns: string[]
      }
      update_member_details: {
        Args: { p_details: Json; p_member_id: string }
        Returns: undefined
      }
      update_member_profile: {
        Args: {
          p_date_of_birth?: string
          p_emergency_contact_name?: string
          p_emergency_contact_phone?: string
          p_full_name: string
          p_gender?: string
          p_medical_notes?: string
          p_member_id: string
        }
        Returns: undefined
      }
      update_package_request: {
        Args: { p_plan_id: string; p_request_id: string }
        Returns: undefined
      }
      verify_invoice_payment: { Args: { p_payment_id: string }; Returns: Json }
      verify_shop_order_payment: {
        Args: { p_order_id: string }
        Returns: undefined
      }
      waiver_signed_current: { Args: { p_member_id: string }; Returns: boolean }
      waiver_signer_role: {
        Args: { p_member: string; p_signer: string }
        Returns: string
      }
      website_log_field_label: { Args: { p_key: string }; Returns: string }
      website_log_field_list: { Args: { p_changes: Json }; Returns: string }
      website_log_flatten: {
        Args: { p_depth?: number; p_prefix?: string; p_value: Json }
        Returns: Json
      }
      website_log_item_name: {
        Args: { p_row: Json; p_table: string }
        Returns: string
      }
      website_log_item_state: {
        Args: { p_row: Json; p_table: string }
        Returns: Json
      }
      website_log_message: {
        Args: {
          p_action: string
          p_changes: Json
          p_first: boolean
          p_saves: number
          p_subject: string
        }
        Returns: string
      }
      website_log_section_name: {
        Args: { p_row: Database["public"]["Tables"]["page_content"]["Row"] }
        Returns: string
      }
      website_log_section_state: {
        Args: { p_row: Database["public"]["Tables"]["page_content"]["Row"] }
        Returns: Json
      }
      withdraw_package_request: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      write_schedule_log: {
        Args: {
          p_action: string
          p_details: Json
          p_entity_id: string
          p_entity_type: string
          p_message: string
        }
        Returns: undefined
      }
      write_settings_log: {
        Args: {
          p_after: Json
          p_before: Json
          p_entity_type: string
          p_subject: string
        }
        Returns: undefined
      }
      write_website_log: {
        Args: {
          p_action: string
          p_after: Json
          p_before: Json
          p_entity_id: string
          p_entity_type: string
          p_first?: boolean
          p_group: string
          p_subject: string
        }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user" | "coach"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user", "coach"],
    },
  },
} as const
