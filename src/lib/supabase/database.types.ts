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
      admin_order_drafts: {
        Row: {
          customer_id: string
          id: string
          kind: string
          payload: Json
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          customer_id: string
          id?: string
          kind: string
          payload?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          customer_id?: string
          id?: string
          kind?: string
          payload?: Json
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_order_drafts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      app_users: {
        Row: {
          customer_id: string | null
          phone: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          customer_id?: string | null
          phone: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          customer_id?: string | null
          phone?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_users_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      bakery_settings: {
        Row: {
          address: string | null
          email: string | null
          id: number
          name: string
          opening_hours: Json | null
          phone: string | null
          whatsapp: string | null
        }
        Insert: {
          address?: string | null
          email?: string | null
          id?: number
          name: string
          opening_hours?: Json | null
          phone?: string | null
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          email?: string | null
          id?: number
          name?: string
          opening_hours?: Json | null
          phone?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string
          deleted_at: string | null
          id: string
          name: string
          position: number
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name: string
          position: number
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          id?: string
          name?: string
          position?: number
        }
        Relationships: []
      }
      customer_branches: {
        Row: {
          active: boolean
          address: string | null
          created_at: string
          customer_id: string
          delivery_notes: string | null
          id: string
          name: string
          rivhit_code: string | null
        }
        Insert: {
          active?: boolean
          address?: string | null
          created_at?: string
          customer_id: string
          delivery_notes?: string | null
          id?: string
          name: string
          rivhit_code?: string | null
        }
        Update: {
          active?: boolean
          address?: string | null
          created_at?: string
          customer_id?: string
          delivery_notes?: string | null
          id?: string
          name?: string
          rivhit_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_branches_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_contacts: {
        Row: {
          customer_id: string
          email: string | null
          id: string
          is_primary: boolean
          name: string | null
          phone: string | null
        }
        Insert: {
          customer_id: string
          email?: string | null
          id?: string
          is_primary?: boolean
          name?: string | null
          phone?: string | null
        }
        Update: {
          customer_id?: string
          email?: string | null
          id?: string
          is_primary?: boolean
          name?: string | null
          phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_contacts_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_prices: {
        Row: {
          customer_id: string
          price: number
          product_id: string
        }
        Insert: {
          customer_id: string
          price: number
          product_id: string
        }
        Update: {
          customer_id?: string
          price?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_prices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_prices_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          allowed_rounds: Database["public"]["Enums"]["round_id"][]
          blocked: boolean
          business_id: string | null
          code: string
          created_at: string
          delivery_notes: string | null
          id: string
          is_demo: boolean
          name: string
        }
        Insert: {
          address?: string | null
          allowed_rounds?: Database["public"]["Enums"]["round_id"][]
          blocked?: boolean
          business_id?: string | null
          code: string
          created_at?: string
          delivery_notes?: string | null
          id?: string
          is_demo?: boolean
          name: string
        }
        Update: {
          address?: string | null
          allowed_rounds?: Database["public"]["Enums"]["round_id"][]
          blocked?: boolean
          business_id?: string | null
          code?: string
          created_at?: string
          delivery_notes?: string | null
          id?: string
          is_demo?: boolean
          name?: string
        }
        Relationships: []
      }
      cutoff_exceptions: {
        Row: {
          cutoff_at: string | null
          date: string
          label: string
          open: boolean
        }
        Insert: {
          cutoff_at?: string | null
          date: string
          label?: string
          open?: boolean
        }
        Update: {
          cutoff_at?: string | null
          date?: string
          label?: string
          open?: boolean
        }
        Relationships: []
      }
      cutoff_rules: {
        Row: {
          cutoff_time: string
          enabled: boolean
          offset_days: number
          weekday: number
        }
        Insert: {
          cutoff_time?: string
          enabled?: boolean
          offset_days?: number
          weekday: number
        }
        Update: {
          cutoff_time?: string
          enabled?: boolean
          offset_days?: number
          weekday?: number
        }
        Relationships: []
      }
      documents: {
        Row: {
          created_at: string
          error: string | null
          external_id: string | null
          id: string
          link: string | null
          number: string | null
          order_id: string
          status: Database["public"]["Enums"]["doc_status"]
          type: Database["public"]["Enums"]["doc_type"]
        }
        Insert: {
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          link?: string | null
          number?: string | null
          order_id: string
          status?: Database["public"]["Enums"]["doc_status"]
          type?: Database["public"]["Enums"]["doc_type"]
        }
        Update: {
          created_at?: string
          error?: string | null
          external_id?: string | null
          id?: string
          link?: string | null
          number?: string | null
          order_id?: string
          status?: Database["public"]["Enums"]["doc_status"]
          type?: Database["public"]["Enums"]["doc_type"]
        }
        Relationships: [
          {
            foreignKeyName: "documents_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_lines: {
        Row: {
          id: string
          order_id: string
          product_id: string
          product_name: string
          qty: number
          sku: string | null
          unit: Database["public"]["Enums"]["unit_type"]
          unit_price: number
        }
        Insert: {
          id?: string
          order_id: string
          product_id: string
          product_name: string
          qty: number
          sku?: string | null
          unit: Database["public"]["Enums"]["unit_type"]
          unit_price: number
        }
        Update: {
          id?: string
          order_id?: string
          product_id?: string
          product_name?: string
          qty?: number
          sku?: string | null
          unit?: Database["public"]["Enums"]["unit_type"]
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_lines_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
          customer_edit_lock: string | null
        }
        Insert: {
          admin_edited_at?: string | null
          branch_id?: string | null
          cancelled_at?: string | null
          cancelled_by_customer?: boolean
          created_at?: string
          created_by?: string | null
          customer_edited_at?: string | null
          customer_id: string
          delivery_date?: string | null
          edit_of_order_id?: string | null
          feed_at?: string | null
          id?: string
          merged_into_order_id?: string | null
          note?: string | null
          number?: never
          recurring_id?: string | null
          round: Database["public"]["Enums"]["round_id"]
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Update: {
          admin_edited_at?: string | null
          branch_id?: string | null
          cancelled_at?: string | null
          cancelled_by_customer?: boolean
          created_at?: string
          created_by?: string | null
          customer_edited_at?: string | null
          customer_id?: string
          delivery_date?: string | null
          edit_of_order_id?: string | null
          feed_at?: string | null
          id?: string
          merged_into_order_id?: string | null
          note?: string | null
          number?: never
          recurring_id?: string | null
          round?: Database["public"]["Enums"]["round_id"]
          source?: Database["public"]["Enums"]["order_source"]
          status?: Database["public"]["Enums"]["order_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_branch_fk"
            columns: ["branch_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_branches"
            referencedColumns: ["id", "customer_id"]
          },
          {
            foreignKeyName: "orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_edit_of_order_id_fkey"
            columns: ["edit_of_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_merged_into_order_id_fkey"
            columns: ["merged_into_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          available: boolean
          category_id: string
          deleted_at: string | null
          department: Database["public"]["Enums"]["product_department"]
          id: string
          image_path: string | null
          min_qty: number
          name: string
          note: string | null
          position: number
          price: number
          sku: string | null
          step: number
          unavailable_reason: string | null
          unit: Database["public"]["Enums"]["unit_type"]
          weight_grams: number | null
        }
        Insert: {
          available?: boolean
          category_id: string
          deleted_at?: string | null
          department?: Database["public"]["Enums"]["product_department"]
          id?: string
          image_path?: string | null
          min_qty?: number
          name: string
          note?: string | null
          position?: number
          price: number
          sku?: string | null
          step?: number
          unavailable_reason?: string | null
          unit?: Database["public"]["Enums"]["unit_type"]
          weight_grams?: number | null
        }
        Update: {
          available?: boolean
          category_id?: string
          deleted_at?: string | null
          department?: Database["public"]["Enums"]["product_department"]
          id?: string
          image_path?: string | null
          min_qty?: number
          name?: string
          note?: string | null
          position?: number
          price?: number
          sku?: string | null
          step?: number
          unavailable_reason?: string | null
          unit?: Database["public"]["Enums"]["unit_type"]
          weight_grams?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_order_lines: {
        Row: {
          id: string
          product_id: string
          qty: number
          recurring_id: string
        }
        Insert: {
          id?: string
          product_id: string
          qty: number
          recurring_id: string
        }
        Update: {
          id?: string
          product_id?: string
          qty?: number
          recurring_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recurring_order_lines_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recurring_order_lines_recurring_id_fkey"
            columns: ["recurring_id"]
            isOneToOne: false
            referencedRelation: "recurring_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      recurring_orders: {
        Row: {
          branch_id: string | null
          created_at: string
          created_by: string | null
          customer_id: string
          id: string
          name: string
          note: string | null
          round: Database["public"]["Enums"]["round_id"]
          start_date: string | null
          status: Database["public"]["Enums"]["recurring_status"]
          weekdays: number[]
        }
        Insert: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id: string
          id?: string
          name: string
          note?: string | null
          round: Database["public"]["Enums"]["round_id"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["recurring_status"]
          weekdays: number[]
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          created_by?: string | null
          customer_id?: string
          id?: string
          name?: string
          note?: string | null
          round?: Database["public"]["Enums"]["round_id"]
          start_date?: string | null
          status?: Database["public"]["Enums"]["recurring_status"]
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "recurring_orders_branch_fk"
            columns: ["branch_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customer_branches"
            referencedColumns: ["id", "customer_id"]
          },
          {
            foreignKeyName: "recurring_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      customer_edit_lock: {
        Args: { "": Database["public"]["Tables"]["orders"]["Row"] }
        Returns: {
          error: true
        } & "the function public.customer_edit_lock with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache"
      }
      fn_admin_lock_merge_target: {
        Args: {
          p_branch_id: string
          p_customer_id: string
          p_date: string
          p_round: Database["public"]["Enums"]["round_id"]
          p_target_id: string
        }
        Returns: undefined
      }
      fn_admin_merge_lines: {
        Args: { p_lines: Json; p_target_id: string }
        Returns: undefined
      }
      fn_append_note: {
        Args: { p_added: string; p_existing: string }
        Returns: string
      }
      fn_assert_new_products_available: {
        Args: { p_lines: Json; p_order_id: string }
        Returns: undefined
      }
      fn_current_customer_id: { Args: never; Returns: string }
      fn_cutoff_at: { Args: { p_delivery_date: string }; Returns: string }
      fn_demo_customer_id: { Args: never; Returns: string }
      fn_find_merge_target: {
        Args: {
          p_branch_id: string
          p_customer_id: string
          p_date: string
          p_exclude_id: string
          p_round: Database["public"]["Enums"]["round_id"]
        }
        Returns: string
      }
      fn_is_admin: { Args: never; Returns: boolean }
      fn_materialize_recurring_occurrence_internal: {
        Args: { p_date: string; p_patch: Json; p_recurring_id: string }
        Returns: string
      }
      fn_merge_lines_into: {
        Args: { p_customer_id: string; p_lines: Json; p_target_id: string }
        Returns: undefined
      }
      fn_order_customer_lock: {
        Args: { p_order: Database["public"]["Tables"]["orders"]["Row"] }
        Returns: string
      }
      fn_raise_customer_lock: {
        Args: { p_order_number: number; p_reason: string }
        Returns: undefined
      }
      fn_recurring_occurrences: {
        Args: { p_date: string }
        Returns: {
          branch_id: string
          created_at: string
          created_by: string
          customer_id: string
          name: string
          note: string
          product_id: string
          product_name: string
          qty: number
          recurring_id: string
          round: Database["public"]["Enums"]["round_id"]
          sku: string
          unit: Database["public"]["Enums"]["unit_type"]
          unit_price: number
        }[]
      }
      job_close_completed_orders: { Args: never; Returns: undefined }
      job_close_upcoming_recurring: { Args: never; Returns: undefined }
      job_expire_stale_drafts: { Args: never; Returns: undefined }
      rpc_admin_add_to_order: {
        Args: {
          p_branch_id?: string
          p_customer_id: string
          p_delivery_date: string
          p_lines: Json
          p_note: string
          p_round: Database["public"]["Enums"]["round_id"]
          p_target_id: string
        }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_admin_update_order: {
        Args: {
          p_branch_id?: string
          p_delivery_date?: string
          p_expected_updated_at?: string
          p_lines: Json
          p_merge_into_id?: string
          p_note: string
          p_order_id: string
          p_round?: Database["public"]["Enums"]["round_id"]
          p_set_note: boolean
        }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_begin_delivery_note: { Args: { p_order_id: string }; Returns: string }
      rpc_confirm_order: {
        Args: { p_order_id: string }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_customer_apply_edit: {
        Args: { p_draft_id: string }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_customer_cancel_order: {
        Args: { p_expected_updated_at: string; p_order_id: string }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_customer_start_edit: { Args: { p_order_id: string }; Returns: string }
      rpc_customer_update_order: {
        Args: {
          p_branch_id: string
          p_delivery_date: string
          p_expected_updated_at: string
          p_lines: Json
          p_note: string
          p_order_id: string
          p_round: Database["public"]["Enums"]["round_id"]
        }
        Returns: {
          admin_edited_at: string | null
          branch_id: string | null
          cancelled_at: string | null
          cancelled_by_customer: boolean
          created_at: string
          created_by: string | null
          customer_edited_at: string | null
          customer_id: string
          delivery_date: string | null
          edit_of_order_id: string | null
          feed_at: string | null
          id: string
          merged_into_order_id: string | null
          note: string | null
          number: number
          recurring_id: string | null
          round: Database["public"]["Enums"]["round_id"]
          source: Database["public"]["Enums"]["order_source"]
          status: Database["public"]["Enums"]["order_status"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rpc_materialize_recurring_occurrence: {
        Args: { p_date: string; p_patch?: Json; p_recurring_id: string }
        Returns: string
      }
      rpc_reset_demo: { Args: never; Returns: undefined }
    }
    Enums: {
      app_role: "customer" | "admin"
      doc_status: "pending" | "issued" | "error"
      doc_type: "delivery_note" | "invoice"
      order_source: "manual" | "recurring" | "admin"
      order_status: "draft" | "approved" | "completed" | "cancelled"
      product_department:
        | "production"
        | "cakes"
        | "baked_frozen"
        | "engel"
        | "none"
      recurring_status: "active" | "paused" | "cancelled"
      round_id: "morning" | "noon"
      unit_type: "unit" | "kg"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      app_role: ["customer", "admin"],
      doc_status: ["pending", "issued", "error"],
      doc_type: ["delivery_note", "invoice"],
      order_source: ["manual", "recurring", "admin"],
      order_status: ["draft", "approved", "completed", "cancelled"],
      product_department: [
        "production",
        "cakes",
        "baked_frozen",
        "engel",
        "none",
      ],
      recurring_status: ["active", "paused", "cancelled"],
      round_id: ["morning", "noon"],
      unit_type: ["unit", "kg"],
    },
  },
} as const

