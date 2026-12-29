export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export interface TaskBoardLabel { id: string; name: string; color: string }
export interface TaskChecklistEntry { id: string; text: string; done: boolean }

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          display_name: string | null
          created_at: string
          avatar_url: string | null
        }
        Insert: {
          id: string
          display_name?: string | null
          created_at?: string
          avatar_url?: string | null
        }
        Update: {
          id?: string
          display_name?: string | null
          created_at?: string
          avatar_url?: string | null
        }
        Relationships: []
      }
      song_references: {
        Row: {
          id: string
          workspace_id: string
          song_id: string
          source: string
          url: string
          external_id: string | null
          label: string
          title: string | null
          artist: string | null
          thumbnail_url: string | null
          duration_ms: number | null
          moments: Json
          position: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          song_id: string
          source: string
          url: string
          external_id?: string | null
          label?: string
          title?: string | null
          artist?: string | null
          thumbnail_url?: string | null
          duration_ms?: number | null
          moments?: Json
          position?: number
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          song_id?: string
          source?: string
          url?: string
          external_id?: string | null
          label?: string
          title?: string | null
          artist?: string | null
          thumbnail_url?: string | null
          duration_ms?: number | null
          moments?: Json
          position?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      show_types: {
        Row: {
          id: string
          workspace_id: string
          name: string
          tags: string[]
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          tags?: string[]
          created_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          tags?: string[]
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      merch_payment_proofs: {
        Row: {
          id: string
          workspace_id: string
          sale_id: string
          file_path: string
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          sale_id: string
          file_path: string
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          sale_id?: string
          file_path?: string
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      song_duplicate_links: {
        Row: {
          workspace_id: string
          song_a: string
          song_b: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          workspace_id: string
          song_a: string
          song_b: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          workspace_id?: string
          song_a?: string
          song_b?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      song_not_duplicates: {
        Row: {
          workspace_id: string
          song_a: string
          song_b: string
          created_by: string | null
          created_at: string
        }
        Insert: {
          workspace_id: string
          song_a: string
          song_b: string
          created_by?: string | null
          created_at?: string
        }
        Update: {
          workspace_id?: string
          song_a?: string
          song_b?: string
          created_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      song_group_notes: {
        Row: {
          id: string
          workspace_id: string
          song_id: string
          group_id: string
          content: string
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          song_id: string
          group_id: string
          content?: string
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          song_id?: string
          group_id?: string
          content?: string
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      workspace_group_members: {
        Row: {
          group_id: string
          user_id: string
          workspace_id: string
        }
        Insert: {
          group_id: string
          user_id: string
          workspace_id: string
        }
        Update: {
          group_id?: string
          user_id?: string
          workspace_id?: string
        }
        Relationships: []
      }
      workspace_groups: {
        Row: {
          id: string
          workspace_id: string
          name: string
          color: string
          sees: string
          position: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          color?: string
          sees?: string
          position?: number
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          color?: string
          sees?: string
          position?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      songs: {
        Row: {
          tags: string[]
          workspace_id: string | null
          id: string
          created_by: string
          updated_by: string | null
          title: string
          artist: string | null
          song_key: string | null
          bpm: number | null
          time_signature: string | null
          chord_chart: string | null
          cover_url: string | null
          notes: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          tags?: string[]
          workspace_id?: string | null
          id?: string
          created_by: string
          updated_by?: string | null
          title: string
          artist?: string | null
          song_key?: string | null
          bpm?: number | null
          time_signature?: string | null
          chord_chart?: string | null
          cover_url?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          tags?: string[]
          workspace_id?: string | null
          id?: string
          created_by?: string
          updated_by?: string | null
          title?: string
          artist?: string | null
          song_key?: string | null
          bpm?: number | null
          time_signature?: string | null
          chord_chart?: string | null
          cover_url?: string | null
          notes?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      setlists: {
        Row: {
          show_type_id: string | null
          workspace_id: string | null
          id: string
          created_by: string
          updated_by: string | null
          title: string
          show_date: string | null
          venue: string | null
          notes: string | null
          show_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          show_type_id?: string | null
          workspace_id?: string | null
          id?: string
          created_by: string
          updated_by?: string | null
          title: string
          show_date?: string | null
          venue?: string | null
          notes?: string | null
          show_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          show_type_id?: string | null
          workspace_id?: string | null
          id?: string
          created_by?: string
          updated_by?: string | null
          title?: string
          show_date?: string | null
          venue?: string | null
          notes?: string | null
          show_id?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'setlists_show_id_fkey'
            columns: ['show_id']
            isOneToOne: false
            referencedRelation: 'shows'
            referencedColumns: ['id']
          }
        ]
      }
      setlist_songs: {
        Row: {
          id: string
          setlist_id: string
          song_id: string
          position: number
          section: string | null
          needs_work: boolean
          created_at: string
          workspace_id: string
        }
        Insert: {
          id?: string
          // Filled from the setlist by a trigger.
          workspace_id?: string
          setlist_id: string
          song_id: string
          position?: number
          section?: string | null
          needs_work?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          setlist_id?: string
          song_id?: string
          position?: number
          section?: string | null
          needs_work?: boolean
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'setlist_songs_setlist_id_fkey'
            columns: ['setlist_id']
            isOneToOne: false
            referencedRelation: 'setlists'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'setlist_songs_song_id_fkey'
            columns: ['song_id']
            isOneToOne: false
            referencedRelation: 'songs'
            referencedColumns: ['id']
          }
        ]
      }
      shows: {
        Row: {
          workspace_id: string | null
          visibility: string
          id: string
          title: string
          show_date: string | null
          venue: string | null
          split_at: string | null
          fee: number | null
          fee_received: boolean
          payment_reference: string | null
          tds_applicable: boolean
          tds_percentage: number | null
          tds_amount: number | null
          tds_filed: boolean
          tds_certificate_received: boolean
          booking_status: string | null
          poc_name: string | null
          poc_phone: string | null
          poc_email: string | null
          event_management_id: string | null
          format: string | null
          media_url: string | null
          notes: string | null
          created_by: string
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          title: string
          show_date?: string | null
          venue?: string | null
          split_at?: string | null
          fee?: number | null
          fee_received?: boolean
          payment_reference?: string | null
          tds_applicable?: boolean
          tds_percentage?: number | null
          tds_amount?: number | null
          tds_filed?: boolean
          tds_certificate_received?: boolean
          booking_status?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          poc_email?: string | null
          event_management_id?: string | null
          format?: string | null
          media_url?: string | null
          notes?: string | null
          created_by: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          title?: string
          show_date?: string | null
          venue?: string | null
          split_at?: string | null
          fee?: number | null
          fee_received?: boolean
          payment_reference?: string | null
          tds_applicable?: boolean
          tds_percentage?: number | null
          tds_amount?: number | null
          tds_filed?: boolean
          tds_certificate_received?: boolean
          booking_status?: string | null
          poc_name?: string | null
          poc_phone?: string | null
          poc_email?: string | null
          event_management_id?: string | null
          format?: string | null
          media_url?: string | null
          notes?: string | null
          created_by?: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'shows_event_management_id_fkey'
            columns: ['event_management_id']
            isOneToOne: false
            referencedRelation: 'event_management'
            referencedColumns: ['id']
          }
        ]
      }
      event_management: {
        Row: {
          workspace_id: string | null
          id: string
          name: string
          contact_name: string | null
          contact_phone: string | null
          contact_email: string | null
          base_location: string | null
          notes: string | null
          created_by: string
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          name: string
          contact_name?: string | null
          contact_phone?: string | null
          contact_email?: string | null
          base_location?: string | null
          notes?: string | null
          created_by: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          workspace_id?: string | null
          id?: string
          name?: string
          contact_name?: string | null
          contact_phone?: string | null
          contact_email?: string | null
          base_location?: string | null
          notes?: string | null
          created_by?: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      notes: {
        Row: {
          workspace_id: string | null
          id: string
          title: string
          content: string | null
          drawings: Json | null
          created_by: string
          updated_by: string | null
          created_at: string
          updated_at: string
          assigned_to: string | null
          due_date: string | null
          completed_at: string | null
          remind_days_before: number | null
          pinned: boolean
          archived_at: string | null
          color: string | null
          recurrence: string | null
          labels: string[] | null
          visibility: string
          show_id: string | null
          song_id: string | null
          deleted_at: string | null
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          title: string
          content?: string | null
          drawings?: Json | null
          created_by: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          assigned_to?: string | null
          due_date?: string | null
          completed_at?: string | null
          remind_days_before?: number | null
          pinned?: boolean
          archived_at?: string | null
          color?: string | null
          recurrence?: string | null
          labels?: string[] | null
          visibility?: string
          show_id?: string | null
          song_id?: string | null
          deleted_at?: string | null
        }
        Update: {
          workspace_id?: string | null
          id?: string
          title?: string
          content?: string | null
          drawings?: Json | null
          created_by?: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          assigned_to?: string | null
          due_date?: string | null
          completed_at?: string | null
          remind_days_before?: number | null
          pinned?: boolean
          archived_at?: string | null
          color?: string | null
          recurrence?: string | null
          labels?: string[] | null
          visibility?: string
          show_id?: string | null
          song_id?: string | null
          deleted_at?: string | null
        }
        Relationships: []
      }
      note_checklist_items: {
        Row: {
          id: string
          note_id: string
          text: string
          done: boolean
          position: number
          created_at: string
          assigned_to: string | null
        }
        Insert: {
          id?: string
          note_id: string
          text: string
          done?: boolean
          position?: number
          created_at?: string
          assigned_to?: string | null
        }
        Update: {
          id?: string
          note_id?: string
          text?: string
          done?: boolean
          position?: number
          created_at?: string
          assigned_to?: string | null
        }
        Relationships: []
      }
      task_boards: {
        Row: {
          workspace_id: string
          id: string
          name: string
          labels: TaskBoardLabel[]
          archived_at: string | null
          created_by: string
          created_at: string
          /** The workspace's General list (tasks with no list picked). Missing until the General list SQL runs. */
          is_general?: boolean
        }
        Insert: {
          workspace_id?: string
          id?: string
          name: string
          labels?: TaskBoardLabel[]
          archived_at?: string | null
          created_by: string
          created_at?: string
          is_general?: boolean
        }
        Update: {
          workspace_id?: string
          id?: string
          name?: string
          labels?: TaskBoardLabel[]
          is_general?: boolean
          archived_at?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      task_buckets: {
        Row: {
          workspace_id: string
          id: string
          board_id: string
          name: string
          position: number
          created_at: string
        }
        Insert: {
          workspace_id?: string
          id?: string
          board_id: string
          name: string
          position?: number
          created_at?: string
        }
        Update: {
          workspace_id?: string
          id?: string
          board_id?: string
          name?: string
          position?: number
          created_at?: string
        }
        Relationships: []
      }
      task_fields: {
        Row: {
          id: string
          workspace_id: string
          name: string
          type: string
          options: Json
          position: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          type: string
          options?: Json
          position?: number
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          type?: string
          options?: Json
          position?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          workspace_id: string
          id: string
          board_id: string
          bucket_id: string
          title: string
          description: string | null
          progress: string
          priority: string
          start_date: string | null
          due_date: string | null
          completed_at: string | null
          position: number
          remind_days_before: number | null
          recurrence: string | null
          assignee_ids: string[]
          label_ids: string[]
          checklist: TaskChecklistEntry[]
          source_note_id: string | null
          created_by: string
          updated_by: string | null
          created_at: string
          updated_at: string
          custom: Json
        }
        Insert: {
          workspace_id?: string
          id?: string
          board_id: string
          bucket_id: string
          title: string
          description?: string | null
          progress?: string
          priority?: string
          start_date?: string | null
          due_date?: string | null
          completed_at?: string | null
          position?: number
          remind_days_before?: number | null
          recurrence?: string | null
          assignee_ids?: string[]
          label_ids?: string[]
          checklist?: TaskChecklistEntry[]
          source_note_id?: string | null
          created_by: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          custom?: Json
        }
        Update: {
          workspace_id?: string
          id?: string
          board_id?: string
          bucket_id?: string
          title?: string
          description?: string | null
          progress?: string
          priority?: string
          start_date?: string | null
          due_date?: string | null
          completed_at?: string | null
          position?: number
          remind_days_before?: number | null
          recurrence?: string | null
          assignee_ids?: string[]
          label_ids?: string[]
          checklist?: TaskChecklistEntry[]
          source_note_id?: string | null
          created_by?: string
          updated_by?: string | null
          created_at?: string
          updated_at?: string
          custom?: Json
        }
        Relationships: []
      }
      finance_accounts: {
        Row: {
          id: string
          workspace_id: string
          name: string
          kind: string
          held_by: string | null
          upi_id: string | null
          archived_at: string | null
          position: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          kind?: string
          held_by?: string | null
          upi_id?: string | null
          archived_at?: string | null
          position?: number
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          kind?: string
          held_by?: string | null
          upi_id?: string | null
          archived_at?: string | null
          position?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      finance_account_checks: {
        Row: {
          id: string
          workspace_id: string
          account_id: string
          checked_on: string
          bank_balance: number
          recorded_balance: number
          difference: number
          note: string | null
          adjustment_id: string | null
          checked_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          account_id: string
          checked_on?: string
          bank_balance: number
          recorded_balance: number
          difference: number
          note?: string | null
          adjustment_id?: string | null
          checked_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          account_id?: string
          checked_on?: string
          bank_balance?: number
          recorded_balance?: number
          difference?: number
          note?: string | null
          adjustment_id?: string | null
          checked_by?: string
          created_at?: string
        }
        Relationships: []
      }
      finance_projects: {
        Row: {
          id: string
          workspace_id: string
          name: string
          start_date: string | null
          end_date: string | null
          budget: number | null
          archived_at: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          start_date?: string | null
          end_date?: string | null
          budget?: number | null
          archived_at?: string | null
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          start_date?: string | null
          end_date?: string | null
          budget?: number | null
          archived_at?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      finance_recurring: {
        Row: {
          id: string
          workspace_id: string
          description: string
          amount: number
          category: string | null
          member_id: string | null
          project_id: string | null
          frequency: string
          start_date: string
          end_date: string | null
          paused: boolean
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          description: string
          amount: number
          category?: string | null
          member_id?: string | null
          project_id?: string | null
          frequency: string
          start_date: string
          end_date?: string | null
          paused?: boolean
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          description?: string
          amount?: number
          category?: string | null
          member_id?: string | null
          project_id?: string | null
          frequency?: string
          start_date?: string
          end_date?: string | null
          paused?: boolean
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      finance_requests: {
        Row: {
          id: string
          workspace_id: string
          submitted_by: string
          member_id: string | null
          account_id: string | null
          amount: number
          description: string
          category: string | null
          show_id: string | null
          budget_id: string | null
          project_id: string | null
          tags: string[]
          date: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          submitted_by?: string
          member_id?: string | null
          account_id?: string | null
          amount: number
          description: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          project_id?: string | null
          tags?: string[]
          date?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          submitted_by?: string
          member_id?: string | null
          account_id?: string | null
          amount?: number
          description?: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          project_id?: string | null
          tags?: string[]
          date?: string
          created_at?: string
        }
        Relationships: []
      }
      finance_transactions: {
        Row: {
          workspace_id: string | null
          id: string
          member_id: string | null
          account_id: string | null
          transfer_id: string | null
          split_run_id: string | null
          amount: number
          description: string
          category: string | null
          show_id: string | null
          budget_id: string | null
          date: string
          recorded_by: string
          created_at: string
          tags: string[]
          project_id: string | null
          recurring_id: string | null
          pending_since: string | null
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          member_id?: string | null
          account_id?: string | null
          transfer_id?: string | null
          split_run_id?: string | null
          amount: number
          description: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          date?: string
          recorded_by: string
          created_at?: string
          tags?: string[]
          project_id?: string | null
          recurring_id?: string | null
          pending_since?: string | null
        }
        Update: {
          workspace_id?: string | null
          id?: string
          member_id?: string | null
          account_id?: string | null
          transfer_id?: string | null
          split_run_id?: string | null
          amount?: number
          description?: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          date?: string
          recorded_by?: string
          created_at?: string
          tags?: string[]
          project_id?: string | null
          recurring_id?: string | null
          pending_since?: string | null
        }
        Relationships: []
      }
      pending_entries: {
        Row: {
          id: string
          workspace_id: string
          created_by: string | null
          member_id: string | null
          account_id: string | null
          amount: number
          description: string
          category: string | null
          show_id: string | null
          budget_id: string | null
          project_id: string | null
          tags: string[]
          date: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          created_by?: string | null
          member_id?: string | null
          account_id?: string | null
          amount: number
          description: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          project_id?: string | null
          tags?: string[]
          date?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          created_by?: string | null
          member_id?: string | null
          account_id?: string | null
          amount?: number
          description?: string
          category?: string | null
          show_id?: string | null
          budget_id?: string | null
          project_id?: string | null
          tags?: string[]
          date?: string
          created_at?: string
        }
        Relationships: []
      }
      pending_payments: {
        Row: {
          workspace_id: string | null
          id: string
          from_member: string | null
          from_account: string | null
          paid_by: string | null
          paid_ref: string | null
          split_run_id: string | null
          to_member: string
          amount: number
          description: string
          category: string
          show_id: string | null
          created_at: string
          paid_at: string | null
          paid_transaction_id: string | null
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          from_member?: string | null
          from_account?: string | null
          paid_by?: string | null
          paid_ref?: string | null
          split_run_id?: string | null
          to_member: string
          amount: number
          description: string
          category?: string
          show_id?: string | null
          created_at?: string
          paid_at?: string | null
          paid_transaction_id?: string | null
        }
        Update: {
          workspace_id?: string | null
          id?: string
          from_member?: string | null
          from_account?: string | null
          paid_by?: string | null
          paid_ref?: string | null
          split_run_id?: string | null
          to_member?: string
          amount?: number
          description?: string
          category?: string
          show_id?: string | null
          created_at?: string
          paid_at?: string | null
          paid_transaction_id?: string | null
        }
        Relationships: []
      }
      access_grants: {
        Row: {
          id: string
          workspace_id: string
          user_id: string
          section: string
          item_id: string
          level: 'view' | 'edit'
          until: string | null
          granted_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          user_id: string
          section: string
          item_id: string
          level?: 'view' | 'edit'
          until?: string | null
          granted_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          user_id?: string
          section?: string
          item_id?: string
          level?: 'view' | 'edit'
          until?: string | null
          granted_by?: string | null
          created_at?: string
        }
        Relationships: []
      }
      budgets: {
        Row: {
          workspace_id: string | null
          id: string
          name: string
          allocated_amount: number
          recurrence: 'none' | 'monthly'
          start_date: string
          end_date: string | null
          status: 'active' | 'closed'
          created_by: string
          created_at: string
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          name: string
          allocated_amount: number
          recurrence?: 'none' | 'monthly'
          start_date?: string
          end_date?: string | null
          status?: 'active' | 'closed'
          created_by: string
          created_at?: string
        }
        Update: {
          workspace_id?: string | null
          id?: string
          name?: string
          allocated_amount?: number
          recurrence?: 'none' | 'monthly'
          start_date?: string
          end_date?: string | null
          status?: 'active' | 'closed'
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      budget_adjustments: {
        Row: {
          id: string
          budget_id: string
          kind: 'created' | 'top_up' | 'reduce' | 'closed' | 'reopened'
          delta: number
          note: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          budget_id: string
          kind: 'created' | 'top_up' | 'reduce' | 'closed' | 'reopened'
          delta?: number
          note?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          budget_id?: string
          kind?: 'created' | 'top_up' | 'reduce' | 'closed' | 'reopened'
          delta?: number
          note?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      workspaces: {
        Row: {
          id: string
          name: string
          type: string
          owner_id: string
          plan: string
          status: string
          trial_ends_at: string | null
          past_due_since: string | null
          read_only_until: string | null
          blocked_at: string | null
          settings: Json
          created_at: string
          color: string
          kind: string | null
          description: string | null
          avatar_url: string | null
        }
        Insert: {
          id?: string
          name: string
          type?: string
          owner_id: string
          plan?: string
          status?: string
          trial_ends_at?: string | null
          past_due_since?: string | null
          read_only_until?: string | null
          blocked_at?: string | null
          settings?: Json
          created_at?: string
          color?: string
          kind?: string | null
          description?: string | null
          avatar_url?: string | null
        }
        Update: {
          id?: string
          name?: string
          type?: string
          owner_id?: string
          plan?: string
          status?: string
          trial_ends_at?: string | null
          past_due_since?: string | null
          read_only_until?: string | null
          blocked_at?: string | null
          settings?: Json
          created_at?: string
          color?: string
          kind?: string | null
          description?: string | null
          avatar_url?: string | null
        }
        Relationships: []
      }
      workspace_members: {
        Row: {
          workspace_id: string
          user_id: string
          role: string
          permissions: Json
          created_at: string
          invited_by: string | null
        }
        Insert: {
          workspace_id: string
          user_id: string
          role?: string
          permissions?: Json
          created_at?: string
          invited_by?: string | null
        }
        Update: {
          workspace_id?: string
          user_id?: string
          role?: string
          permissions?: Json
          created_at?: string
        }
        Relationships: []
      }
      workspace_invites: {
        Row: {
          id: string
          workspace_id: string
          token: string
          role: string
          permissions: Json
          created_by: string
          expires_at: string
          max_uses: number | null
          use_count: number
          revoked_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          token?: string
          role?: string
          permissions?: Json
          created_by?: string
          expires_at?: string
          max_uses?: number | null
          use_count?: number
          revoked_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          token?: string
          role?: string
          permissions?: Json
          created_by?: string
          expires_at?: string
          max_uses?: number | null
          use_count?: number
          revoked_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      plan_features: {
        Row: {
          plan: string
          feature: string
          value: Json
        }
        Insert: {
          plan: string
          feature: string
          value?: Json
        }
        Update: {
          plan?: string
          feature?: string
          value?: Json
        }
        Relationships: []
      }
      split_runs: {
        Row: {
          workspace_id: string | null
          id: string
          created_at: string
          created_by: string | null
          band_pct: number | null
          total_net: number
          total_band_fund: number | null
          shows: Json
          payments: Json
          report: Json | null
          reconstructed: boolean
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          created_at?: string
          created_by?: string | null
          band_pct?: number | null
          total_net?: number
          total_band_fund?: number | null
          shows?: Json
          payments?: Json
          report?: Json | null
          reconstructed?: boolean
        }
        Update: {
          workspace_id?: string | null
          id?: string
          created_at?: string
          created_by?: string | null
          band_pct?: number | null
          total_net?: number
          total_band_fund?: number | null
          shows?: Json
          payments?: Json
          report?: Json | null
          reconstructed?: boolean
        }
        Relationships: []
      }
      device_push_tokens: {
        Row: { id: string; profile_id: string; token: string; platform: string; created_at: string; last_seen_at: string }
        Insert: { id?: string; profile_id: string; token: string; platform: string; created_at?: string; last_seen_at?: string }
        Update: { id?: string; profile_id?: string; token?: string; platform?: string; created_at?: string; last_seen_at?: string }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          id: string
          profile_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at: string
        }
        Insert: {
          id?: string
          profile_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at?: string
        }
        Update: {
          id?: string
          profile_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          created_at?: string
        }
        Relationships: []
      }
      calendar_events: {
        Row: {
          workspace_id: string | null
          visibility: string
          id: string
          title: string
          start_date: string
          end_date: string
          notes: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          title: string
          start_date: string
          end_date: string
          notes?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          title?: string
          start_date?: string
          end_date?: string
          notes?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      unavailability: {
        Row: {
          workspace_id: string | null
          visibility: string
          id: string
          member_id: string
          start_date: string
          end_date: string
          reason: string | null
          created_at: string
        }
        Insert: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          member_id: string
          start_date: string
          end_date: string
          reason?: string | null
          created_at?: string
        }
        Update: {
          workspace_id?: string | null
          visibility?: string
          id?: string
          member_id?: string
          start_date?: string
          end_date?: string
          reason?: string | null
          created_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          id: string
          recipient_id: string
          sender_id: string | null
          title: string
          body: string | null
          link: string | null
          workspace_id: string | null
          type: string
          read_at: string | null
          created_at: string
          dedupe_key: string | null
        }
        Insert: {
          id?: string
          recipient_id: string
          sender_id?: string | null
          title: string
          body?: string | null
          link?: string | null
          workspace_id?: string | null
          type?: string
          read_at?: string | null
          created_at?: string
          // Service role only (the reminder job).
          dedupe_key?: string | null
        }
        Update: {
          id?: string
          recipient_id?: string
          sender_id?: string | null
          title?: string
          body?: string | null
          link?: string | null
          workspace_id?: string | null
          type?: string
          read_at?: string | null
          created_at?: string
        }
        Relationships: []
      }
      show_documents: {
        Row: {
          id: string
          workspace_id: string
          show_id: string
          kind: string
          file_name: string
          file_path: string
          mime_type: string
          size_bytes: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id?: string
          show_id: string
          kind?: string
          file_name: string
          file_path: string
          mime_type: string
          size_bytes: number
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          show_id?: string
          kind?: string
          file_name?: string
          file_path?: string
          mime_type?: string
          size_bytes?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      recordings: {
        Row: {
          workspace_id: string | null
          id: string
          title: string
          file_path: string
          duration_seconds: number
          mime_type: string
          song_id: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          workspace_id?: string | null
          id?: string
          title: string
          file_path: string
          duration_seconds: number
          mime_type: string
          song_id?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          workspace_id?: string | null
          id?: string
          title?: string
          file_path?: string
          duration_seconds?: number
          mime_type?: string
          song_id?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recordings_song_id_fkey"
            columns: ["song_id"]
            referencedRelation: "songs"
            referencedColumns: ["id"]
          }
        ]
      }
      platform_admins: {
        Row: { user_id: string; created_at: string }
        Insert: { user_id: string; created_at?: string }
        Update: { user_id?: string; created_at?: string }
        Relationships: []
      }
      platform_settings: {
        Row: { id: number; core_features: string[]; today: Json; updated_at: string; updated_by: string | null }
        Insert: { id?: number; core_features?: string[]; today?: Json; updated_at?: string; updated_by?: string | null }
        Update: { id?: number; core_features?: string[]; today?: Json; updated_at?: string; updated_by?: string | null }
        Relationships: []
      }
      announcements: {
        Row: {
          id: string; title: string; body: string | null; link_url: string | null; link_label: string | null; tone: string
          workspace_ids: string[] | null; starts_at: string; ends_at: string | null; created_at: string; created_by: string | null
        }
        Insert: {
          id?: string; title: string; body?: string | null; link_url?: string | null; link_label?: string | null; tone?: string
          workspace_ids?: string[] | null; starts_at?: string; ends_at?: string | null; created_at?: string; created_by?: string | null
        }
        Update: {
          id?: string; title?: string; body?: string | null; link_url?: string | null; link_label?: string | null; tone?: string
          workspace_ids?: string[] | null; starts_at?: string; ends_at?: string | null; created_at?: string; created_by?: string | null
        }
        Relationships: []
      }
      merch_items: {
        Row: {
          id: string
          workspace_id: string
          name: string
          kind: string | null
          description: string | null
          image_url: string | null
          price: number
          archived_at: string | null
          position: number
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          name: string
          kind?: string | null
          description?: string | null
          image_url?: string | null
          price?: number
          archived_at?: string | null
          position?: number
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          name?: string
          kind?: string | null
          description?: string | null
          image_url?: string | null
          price?: number
          archived_at?: string | null
          position?: number
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      merch_variants: {
        Row: {
          id: string
          workspace_id: string
          item_id: string
          label: string
          price: number | null
          low_stock_at: number | null
          archived_at: string | null
          position: number
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          item_id: string
          label?: string
          price?: number | null
          low_stock_at?: number | null
          archived_at?: string | null
          position?: number
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          item_id?: string
          label?: string
          price?: number | null
          low_stock_at?: number | null
          archived_at?: string | null
          position?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merch_variants_item_id_workspace_id_fkey"
            columns: ["item_id"]
            referencedRelation: "merch_items"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_batches: {
        Row: {
          id: string
          workspace_id: string
          date: string
          supplier: string | null
          total_cost: number
          notes: string | null
          finance_transaction_id: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          date?: string
          supplier?: string | null
          total_cost?: number
          notes?: string | null
          finance_transaction_id?: string | null
          created_by?: string
          created_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          date?: string
          supplier?: string | null
          total_cost?: number
          notes?: string | null
          finance_transaction_id?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: []
      }
      merch_online_orders: {
        Row: {
          id: string
          workspace_id: string
          website_order_id: string
          sale_id: string | null
          status: string
          customer_name: string
          email: string | null
          phone: string | null
          address: string | null
          city: string | null
          state: string | null
          pincode: string | null
          lines: Json
          total: number
          payment_ref: string | null
          paid_at: string | null
          source: string
          payment: string
          created_by: string | null
          stock_short: boolean
          tracking_number: string | null
          shipped_at: string | null
          packed_at: string | null
          delivered_at: string | null
          carrier: string | null
          notes: string | null
          cancelled_at: string | null
          cancel_reason: string | null
          refund_in_finance: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          workspace_id: string
          website_order_id: string
          sale_id?: string | null
          status?: string
          customer_name: string
          email?: string | null
          phone?: string | null
          address?: string | null
          city?: string | null
          state?: string | null
          pincode?: string | null
          lines?: Json
          total: number
          payment_ref?: string | null
          paid_at?: string | null
          source?: string
          payment?: string
          created_by?: string | null
          stock_short?: boolean
          tracking_number?: string | null
          shipped_at?: string | null
          packed_at?: string | null
          delivered_at?: string | null
          carrier?: string | null
          notes?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          refund_in_finance?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          workspace_id?: string
          website_order_id?: string
          sale_id?: string | null
          status?: string
          customer_name?: string
          email?: string | null
          phone?: string | null
          address?: string | null
          city?: string | null
          state?: string | null
          pincode?: string | null
          lines?: Json
          total?: number
          payment_ref?: string | null
          paid_at?: string | null
          source?: string
          payment?: string
          created_by?: string | null
          stock_short?: boolean
          tracking_number?: string | null
          shipped_at?: string | null
          packed_at?: string | null
          delivered_at?: string | null
          carrier?: string | null
          notes?: string | null
          cancelled_at?: string | null
          cancel_reason?: string | null
          refund_in_finance?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      merch_sales: {
        Row: {
          approved_amount: number | null
          kit_id: string | null
          id: string
          workspace_id: string
          show_id: string | null
          date: string
          mode: string
          cash_amount: number
          upi_amount: number
          card_amount: number
          online_amount: number
          held_by: string | null
          account_id: string | null
          finance_transaction_id: string | null
          notes: string | null
          created_by: string
          created_at: string
          status: string
          sale_type: string
          customer_name: string | null
          approved_by: string | null
          approved_at: string | null
        }
        Insert: {
          approved_amount?: number | null
          kit_id?: string | null
          id?: string
          workspace_id: string
          show_id?: string | null
          date?: string
          mode?: string
          cash_amount?: number
          upi_amount?: number
          card_amount?: number
          online_amount?: number
          sale_type?: string
          customer_name?: string | null
          held_by?: string | null
          account_id?: string | null
          finance_transaction_id?: string | null
          notes?: string | null
          created_by?: string
          created_at?: string
          status?: string
          approved_by?: string | null
          approved_at?: string | null
        }
        Update: {
          approved_amount?: number | null
          kit_id?: string | null
          id?: string
          workspace_id?: string
          show_id?: string | null
          date?: string
          mode?: string
          cash_amount?: number
          upi_amount?: number
          card_amount?: number
          online_amount?: number
          sale_type?: string
          customer_name?: string | null
          held_by?: string | null
          account_id?: string | null
          finance_transaction_id?: string | null
          notes?: string | null
          created_by?: string
          created_at?: string
          status?: string
          approved_by?: string | null
          approved_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "merch_sales_show_id_fkey"
            columns: ["show_id"]
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_stock_moves: {
        Row: {
          kit_id: string | null
          id: string
          workspace_id: string
          variant_id: string
          qty: number
          reason: string
          unit_cost: number | null
          unit_price: number | null
          show_id: string | null
          batch_id: string | null
          sale_id: string | null
          order_id: string | null
          note: string | null
          date: string
          created_by: string
          created_at: string
        }
        Insert: {
          kit_id?: string | null
          id?: string
          workspace_id: string
          variant_id: string
          qty: number
          reason: string
          unit_cost?: number | null
          unit_price?: number | null
          show_id?: string | null
          batch_id?: string | null
          sale_id?: string | null
          order_id?: string | null
          note?: string | null
          date?: string
          created_by?: string
          created_at?: string
        }
        Update: {
          kit_id?: string | null
          id?: string
          workspace_id?: string
          variant_id?: string
          qty?: number
          reason?: string
          unit_cost?: number | null
          unit_price?: number | null
          show_id?: string | null
          batch_id?: string | null
          sale_id?: string | null
          order_id?: string | null
          note?: string | null
          date?: string
          created_by?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merch_stock_moves_variant_id_workspace_id_fkey"
            columns: ["variant_id"]
            referencedRelation: "merch_variants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_stock_moves_show_id_fkey"
            columns: ["show_id"]
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_stock_moves_batch_id_workspace_id_fkey"
            columns: ["batch_id"]
            referencedRelation: "merch_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_stock_moves_sale_id_workspace_id_fkey"
            columns: ["sale_id"]
            referencedRelation: "merch_sales"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_kits: {
        Row: {
          approved_amount: number | null
          id: string
          workspace_id: string
          show_id: string | null
          lead_id: string | null
          helper_ids: string[]
          status: string
          notes: string | null
          cash_in: number | null
          upi_in: number | null
          card_in: number | null
          close_notes: string | null
          closed_by: string | null
          closed_at: string | null
          approved_by: string | null
          approved_at: string | null
          finance_transaction_id: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          approved_amount?: number | null
          id?: string
          workspace_id: string
          show_id?: string | null
          lead_id?: string | null
          helper_ids?: string[]
          status?: string
          notes?: string | null
          cash_in?: number | null
          upi_in?: number | null
          card_in?: number | null
          close_notes?: string | null
          closed_by?: string | null
          closed_at?: string | null
          approved_by?: string | null
          approved_at?: string | null
          finance_transaction_id?: string | null
          created_by?: string
          created_at?: string
        }
        Update: {
          approved_amount?: number | null
          id?: string
          workspace_id?: string
          show_id?: string | null
          lead_id?: string | null
          helper_ids?: string[]
          status?: string
          notes?: string | null
          cash_in?: number | null
          upi_in?: number | null
          card_in?: number | null
          close_notes?: string | null
          closed_by?: string | null
          closed_at?: string | null
          approved_by?: string | null
          approved_at?: string | null
          finance_transaction_id?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "merch_kits_show_id_workspace_id_fkey"
            columns: ["show_id"]
            referencedRelation: "shows"
            referencedColumns: ["id"]
          },
        ]
      }
      merch_kit_lines: {
        Row: {
          kit_id: string
          workspace_id: string
          variant_id: string
          taken: number
          price: number | null
          returned: number | null
          given: number
          lost: number
        }
        Insert: {
          kit_id: string
          workspace_id: string
          variant_id: string
          taken: number
          price?: number | null
          returned?: number | null
          given?: number
          lost?: number
        }
        Update: {
          kit_id?: string
          workspace_id?: string
          variant_id?: string
          taken?: number
          price?: number | null
          returned?: number | null
          given?: number
          lost?: number
        }
        Relationships: [
          {
            foreignKeyName: "merch_kit_lines_kit_id_workspace_id_fkey"
            columns: ["kit_id"]
            referencedRelation: "merch_kits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "merch_kit_lines_variant_id_workspace_id_fkey"
            columns: ["variant_id"]
            referencedRelation: "merch_variants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      is_platform_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      admin_workspaces: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string; name: string; type: string; kind: string | null; color: string; plan: string; status: string; created_at: string
          owner_id: string; owner_name: string | null; owner_email: string | null; members: number; features: Json; demo: boolean
          today_off: Json; last_active: string | null
        }[]
      }
      admin_users: {
        Args: Record<PropertyKey, never>
        Returns: { id: string; email: string; name: string | null; created_at: string; last_sign_in_at: string | null; confirmed: boolean; is_admin: boolean; workspaces: Json }[]
      }
      admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_update_workspace: {
        Args: { p_workspace: string; p_name: string; p_plan: string; p_status: string }
        Returns: undefined
      }
      admin_delete_workspace: {
        Args: { p_workspace: string; p_confirm_name: string }
        Returns: undefined
      }
      admin_set_today: {
        Args: { p_today: Json }
        Returns: undefined
      }
      admin_set_workspace_today: {
        Args: { p_workspace: string; p_off: string[] }
        Returns: undefined
      }
      today_config: {
        Args: { p_ws: string }
        Returns: Json
      }
      admin_set_workspace_features: {
        Args: { p_workspace: string; p_features: Json }
        Returns: undefined
      }
      merch_online_stock: {
        Args: { p_ws: string }
        Returns: { item_id: string; item_name: string; item_kind: string | null; variant_id: string; label: string; variant_position: number; stock: number; in_kits: number; available: number }[]
      }
      record_online_order: {
        Args: { p_ws: string; p_order: Json; p_holder?: string }
        Returns: Json
      }
      set_online_order_status: {
        Args: { p_ws: string; p_website_order_id: string; p_status: string; p_tracking?: string; p_reason?: string }
        Returns: Json
      }
      record_offline_order: {
        Args: { p_ws: string; p_order: Json }
        Returns: Json
      }
      pay_offline_order: {
        Args: { p_order: string; p_method: string; p_holder?: string; p_proofs?: Json }
        Returns: undefined
      }
      update_offline_order: {
        Args: { p_order: string; p_details: Json }
        Returns: undefined
      }
      move_merch_order: {
        Args: { p_order: string; p_from: string; p_to: string }
        Returns: undefined
      }
      update_merch_order: {
        Args: { p_order: string; p_details: Json }
        Returns: undefined
      }
      update_merch_sale_details: {
        Args: { p_sale: string; p_customer: string; p_notes: string }
        Returns: undefined
      }
      set_merch_giveaway_note: {
        Args: { p_moves: string[]; p_note: string }
        Returns: undefined
      }
      delete_merch_order: {
        Args: { p_order: string }
        Returns: Json
      }
      set_offline_order_status: {
        Args: { p_order: string; p_status: string; p_tracking?: string; p_reason?: string }
        Returns: Json
      }
      delete_merch_sale: {
        Args: { p_sale: string }
        Returns: undefined
      }
      merge_songs: {
        Args: { p_keep: string; p_drop: string }
        Returns: undefined
      }
      create_demo_workspace: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      reset_demo_workspace: {
        Args: { p_ws: string }
        Returns: string
      }
      admin_set_core_features: {
        Args: { p_sections: string[] }
        Returns: undefined
      }
      update_kit_sale: {
        Args: { p_sale: string; p_amount: number; p_method: string }
        Returns: undefined
      }
      invite_crew: {
        Args: { p_token: string }
        Returns: boolean
      }
      approve_merch_kit: {
        Args: { p_kit: string; p_member?: string | null; p_account?: string | null; p_amount?: number | null }
        Returns: string | null
      }
      close_merch_kit: {
        Args: { p_kit: string; p_counts: Json; p_cash: number; p_upi: number; p_card: number; p_notes?: string | null }
        Returns: undefined
      }
      merch_scope: {
        Args: { ws: string }
        Returns: string
      }
      my_merch_kits: {
        Args: { p_ws: string }
        Returns: { id: string; show_id: string | null; show_title: string | null; show_date: string | null; venue: string | null; status: string; lead_id: string | null; helper_ids: string[]; closed_at: string | null; approved_at: string | null }[]
      }
      record_kit_sale: {
        Args: { p_kit: string; p_lines: Json; p_cash?: number; p_upi?: number; p_card?: number; p_notes?: string | null }
        Returns: string
      }
      reopen_merch_kit: {
        Args: { p_kit: string }
        Returns: undefined
      }
      undo_kit_sale: {
        Args: { p_sale: string }
        Returns: undefined
      }
      approve_merch_sales: {
        Args: { p_ids: string[]; p_member?: string | null; p_account?: string | null; p_amount?: number | null }
        Returns: string | null
      }
      merch_approver: {
        Args: { ws: string }
        Returns: boolean
      }
      calendar_external: {
        Args: { p_ws: string }
        Returns: {
          kind: 'show' | 'event' | 'unavailable'
          item_id: string
          member_id: string
          source_name: string | null
          start_date: string
          end_date: string
          visibility: string
          title: string | null
          detail: string | null
        }[]
      }
      create_workspace: { Args: { p_name: string; p_type?: string; p_kind?: string | null; p_color?: string }; Returns: string }
      update_workspace_details: {
        Args: {
          p_ws: string
          p_name?: string | null
          p_kind?: string | null
          p_description?: string | null
          p_color?: string | null
          p_avatar_url?: string | null
          p_clear_avatar?: boolean
        }
        Returns: undefined
      }
      set_finance_settings: { Args: { p_ws: string; p_settings: Json }; Returns: undefined }
      rename_finance_tag: { Args: { p_ws: string; p_old: string; p_new?: string | null }; Returns: undefined }
      finance_totals: { Args: { p_ws: string }; Returns: Json }
      finance_history: { Args: { p_ws: string; p_limit?: number; p_offset?: number; p_order?: string; p_dir?: string | null; p_kind?: string | null; p_member?: string | null; p_account?: string | null; p_category?: string | null; p_tag?: string | null; p_project?: string | null; p_q?: string | null; p_q_categories?: string[] | null }; Returns: Json }
      confirm_split: { Args: { p_ws: string; p_run: string; p_shows: Json; p_payments: Json; p_record: Json }; Returns: undefined }
      undo_split: { Args: { p_run: string }; Returns: undefined }
      move_money: { Args: { p_ws: string; p_from_account: string | null; p_from_member: string | null; p_to_account: string | null; p_to_member: string | null; p_amount: number; p_from_desc: string; p_to_desc: string; p_date?: string }; Returns: string }
      check_account_balance: { Args: { p_ws: string; p_account: string; p_bank: number; p_date?: string; p_note?: string; p_adjust?: boolean }; Returns: number }
      approve_finance_request: { Args: { p_id: string }; Returns: string }
      approve_all_finance_requests: { Args: { p_ws: string }; Returns: number }
      mark_pending_payment_paid: { Args: { p_id: string; p_date?: string; p_ref?: string }; Returns: string }
      delete_old_guests: { Args: { p_days?: number }; Returns: number }
      settle_pending_entry: { Args: { p_id: string; p_date?: string }; Returns: string }
      make_entry_pending: { Args: { p_id: string }; Returns: string }
      save_device_push_token: { Args: { p_token: string; p_platform: string }; Returns: undefined }
      save_push_subscription: { Args: { p_endpoint: string; p_p256dh: string; p_auth: string }; Returns: undefined }
      transfer_workspace_ownership: { Args: { p_ws: string; p_new_owner: string }; Returns: undefined }
      workspace_attention: {
        Args: Record<string, never>
        Returns: { workspace_id: string; member_count: number; next_show_date: string | null; tasks_due: number }[]
      }
      delete_workspace: { Args: { p_ws: string }; Returns: undefined }
      rename_workspace: { Args: { p_ws: string; p_name: string }; Returns: undefined }
      revoke_workspace_invite: { Args: { p_invite: string }; Returns: undefined }
      accept_workspace_invite: { Args: { p_token: string }; Returns: string }
      join_with_invite: { Args: { p_token: string }; Returns: string }
      invite_my_role: { Args: { p_token: string }; Returns: string | null }
      invite_sections: { Args: { p_token: string }; Returns: Json }
      invite_access: { Args: { p_token: string }; Returns: Json }
      create_invite: {
        Args: { p_ws: string; p_role: string; p_days: number; p_max: number | null; p_sections: Json; p_grants: Json; p_access_until: string | null }
        Returns: string
      }
      set_member_role: {
        Args: { p_ws: string; p_user: string; p_role: string }
        Returns: undefined
      }
      remove_member: {
        Args: { p_ws: string; p_user: string }
        Returns: undefined
      }
      set_member_access: {
        Args: { p_ws: string; p_user: string; p_sections: Json; p_access_until: string | null; p_grants: Json; p_access_manager?: boolean | null }
        Returns: undefined
      }
      invite_preview: {
        Args: { p_token: string }
        Returns: {
          workspace_name: string
          workspace_type: string
          state: string
          workspace_color: string | null
          workspace_avatar_url: string | null
          invited_by_name: string | null
          invite_role: string | null
          expires_at: string | null
          member_count: number | null
        }[]
      }
    }
    Enums: { [_ in never]: never }
    CompositeTypes: { [_ in never]: never }
  }
}
