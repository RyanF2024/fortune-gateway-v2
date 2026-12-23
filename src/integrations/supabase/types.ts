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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      accept_agent_limits: {
        Row: {
          agent_id: string
          allowed_modes: string[]
          frozen: boolean
          id: string
          max_permits_per_day: number
          max_traffic_percent: number
          note: string | null
          organization_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          allowed_modes?: string[]
          frozen?: boolean
          id?: string
          max_permits_per_day?: number
          max_traffic_percent?: number
          note?: string | null
          organization_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agent_id?: string
          allowed_modes?: string[]
          frozen?: boolean
          id?: string
          max_permits_per_day?: number
          max_traffic_percent?: number
          note?: string | null
          organization_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accept_agent_limits_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_agent_limits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_approvals: {
        Row: {
          approver_id: string
          approver_role: string
          created_at: string
          decision_id: string
          id: string
          manifest_hash: string | null
          note: string
          organization_id: string
          request_id: string
          vote: string
        }
        ComputedFields: never
        Insert: {
          approver_id: string
          approver_role: string
          created_at?: string
          decision_id: string
          id?: string
          manifest_hash?: string | null
          note?: string
          organization_id: string
          request_id: string
          vote: string
        }
        Update: {
          approver_id?: string
          approver_role?: string
          created_at?: string
          decision_id?: string
          id?: string
          manifest_hash?: string | null
          note?: string
          organization_id?: string
          request_id?: string
          vote?: string
        }
        Relationships: [
          {
            foreignKeyName: "accept_approvals_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "accept_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_approvals_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_approvals_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "accept_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_decisions: {
        Row: {
          artifact_hash: string | null
          checks: NonNullable<Json>
          created_at: string
          decided_by: string | null
          evidence: NonNullable<Json>
          id: string
          kind: string
          manifest_hash: string | null
          organization_id: string
          outcome: string
          policy_id: string | null
          policy_version: number | null
          reason: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          artifact_hash?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          decided_by?: string | null
          evidence?: NonNullable<Json>
          id?: string
          kind?: string
          manifest_hash?: string | null
          organization_id: string
          outcome: string
          policy_id?: string | null
          policy_version?: number | null
          reason?: string
          request_id: string
        }
        Update: {
          artifact_hash?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          decided_by?: string | null
          evidence?: NonNullable<Json>
          id?: string
          kind?: string
          manifest_hash?: string | null
          organization_id?: string
          outcome?: string
          policy_id?: string | null
          policy_version?: number | null
          reason?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accept_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_decisions_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "accept_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_decisions_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "accept_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_permits: {
        Row: {
          agent_id: string
          decision_id: string | null
          deployment_mode: string
          expires_at: string
          id: string
          issued_at: string
          manifest_hash: string | null
          max_traffic_percent: number
          organization_id: string
          request_id: string
          revoke_reason: string | null
          revoked_at: string | null
          signature: string
          used_at: string | null
          used_for: string | null
          version_id: string
          accept_permit_payload: string | null
        }
        ComputedFields: "accept_permit_payload"
        Insert: {
          agent_id: string
          decision_id?: string | null
          deployment_mode: string
          expires_at: string
          id?: string
          issued_at?: string
          manifest_hash?: string | null
          max_traffic_percent: number
          organization_id: string
          request_id: string
          revoke_reason?: string | null
          revoked_at?: string | null
          signature: string
          used_at?: string | null
          used_for?: string | null
          version_id: string
        }
        Update: {
          agent_id?: string
          decision_id?: string | null
          deployment_mode?: string
          expires_at?: string
          id?: string
          issued_at?: string
          manifest_hash?: string | null
          max_traffic_percent?: number
          organization_id?: string
          request_id?: string
          revoke_reason?: string | null
          revoked_at?: string | null
          signature?: string
          used_at?: string | null
          used_for?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accept_permits_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "accept_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_permits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_permits_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "accept_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_policies: {
        Row: {
          allowed_modes: string[]
          created_at: string
          created_by: string
          dual_approval: boolean
          evidence_max_age_hours: number
          human_approval: boolean
          id: string
          max_traffic_percent: number
          minimum_assurance_level: string
          organization_id: string
          policy_key: string
          prohibited_change_classes: string[]
          required_assurance: boolean
          required_performance: boolean
          required_roles: string[]
          risk_class: string
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          allowed_modes?: string[]
          created_at?: string
          created_by?: string
          dual_approval?: boolean
          evidence_max_age_hours?: number
          human_approval?: boolean
          id?: string
          max_traffic_percent?: number
          minimum_assurance_level?: string
          organization_id: string
          policy_key: string
          prohibited_change_classes?: string[]
          required_assurance?: boolean
          required_performance?: boolean
          required_roles?: string[]
          risk_class: string
          status?: string
          version?: number
        }
        Update: {
          allowed_modes?: string[]
          created_at?: string
          created_by?: string
          dual_approval?: boolean
          evidence_max_age_hours?: number
          human_approval?: boolean
          id?: string
          max_traffic_percent?: number
          minimum_assurance_level?: string
          organization_id?: string
          policy_key?: string
          prohibited_change_classes?: string[]
          required_assurance?: boolean
          required_performance?: boolean
          required_roles?: string[]
          risk_class?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "accept_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_requests: {
        Row: {
          agent_id: string
          candidate_id: string | null
          change_class: string
          created_at: string
          deployment_mode: string
          id: string
          justification: string | null
          latest_decision_id: string | null
          organization_id: string
          requested_by: string
          requested_traffic_percent: number
          risk_class: string
          source_assure_decision_id: string | null
          source_task_id: string | null
          status: string
          status_reason: string | null
          updated_at: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          candidate_id?: string | null
          change_class: string
          created_at?: string
          deployment_mode?: string
          id?: string
          justification?: string | null
          latest_decision_id?: string | null
          organization_id: string
          requested_by?: string
          requested_traffic_percent?: number
          risk_class: string
          source_assure_decision_id?: string | null
          source_task_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          version_id: string
        }
        Update: {
          agent_id?: string
          candidate_id?: string | null
          change_class?: string
          created_at?: string
          deployment_mode?: string
          id?: string
          justification?: string | null
          latest_decision_id?: string | null
          organization_id?: string
          requested_by?: string
          requested_traffic_percent?: number
          risk_class?: string
          source_assure_decision_id?: string | null
          source_task_id?: string | null
          status?: string
          status_reason?: string | null
          updated_at?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accept_requests_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_latest_decision_id_fkey"
            columns: ["latest_decision_id"]
            isOneToOne: false
            referencedRelation: "accept_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_source_assure_decision_id_fkey"
            columns: ["source_assure_decision_id"]
            isOneToOne: false
            referencedRelation: "assure_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accept_requests_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      accept_signing_keys: {
        Row: {
          created_at: string
          id: number
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          secret?: string
        }
        Update: {
          created_at?: string
          id?: number
          secret?: string
        }
        Relationships: []
      }
      acceptance_decisions: {
        Row: {
          candidate_id: string
          created_at: string
          decided_by: string | null
          experiment_id: string
          gates: NonNullable<Json>
          id: string
          kind: string
          note: string | null
          organization_id: string
          policy: NonNullable<Json>
          scores: NonNullable<Json>
          verdict: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          candidate_id: string
          created_at?: string
          decided_by?: string | null
          experiment_id: string
          gates?: NonNullable<Json>
          id?: string
          kind: string
          note?: string | null
          organization_id: string
          policy?: NonNullable<Json>
          scores?: NonNullable<Json>
          verdict: string
          version_id?: string | null
        }
        Update: {
          candidate_id?: string
          created_at?: string
          decided_by?: string | null
          experiment_id?: string
          gates?: NonNullable<Json>
          id?: string
          kind?: string
          note?: string | null
          organization_id?: string
          policy?: NonNullable<Json>
          scores?: NonNullable<Json>
          verdict?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acceptance_decisions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acceptance_decisions_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "replay_experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acceptance_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acceptance_decisions_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      acceptance_policies: {
        Row: {
          agent_id: string
          eli_outcome_criteria: NonNullable<Json>
          max_cost_increase_pct: number
          max_extra_failures: number
          max_latency_increase_pct: number
          max_length_change_pct: number
          min_agreement: number
          min_runs: number
          organization_id: string
          require_human_approval: boolean
          require_improvement: boolean
          require_json_if_baseline_json: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          eli_outcome_criteria?: NonNullable<Json>
          max_cost_increase_pct?: number
          max_extra_failures?: number
          max_latency_increase_pct?: number
          max_length_change_pct?: number
          min_agreement?: number
          min_runs?: number
          organization_id: string
          require_human_approval?: boolean
          require_improvement?: boolean
          require_json_if_baseline_json?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          agent_id?: string
          eli_outcome_criteria?: NonNullable<Json>
          max_cost_increase_pct?: number
          max_extra_failures?: number
          max_latency_increase_pct?: number
          max_length_change_pct?: number
          min_agreement?: number
          min_runs?: number
          organization_id?: string
          require_human_approval?: boolean
          require_improvement?: boolean
          require_json_if_baseline_json?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acceptance_policies_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acceptance_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_contracts: {
        Row: {
          agent_id: string
          allowed_data_domains: string[]
          allowed_tools: string[]
          assurance_profile: string
          forbidden_data_domains: string[]
          forbidden_tools: string[]
          human_approval_requirements: string[]
          irreversible_actions: string[]
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          allowed_data_domains?: string[]
          allowed_tools?: string[]
          assurance_profile?: string
          forbidden_data_domains?: string[]
          forbidden_tools?: string[]
          human_approval_requirements?: string[]
          irreversible_actions?: string[]
          organization_id: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          allowed_data_domains?: string[]
          allowed_tools?: string[]
          assurance_profile?: string
          forbidden_data_domains?: string[]
          forbidden_tools?: string[]
          human_approval_requirements?: string[]
          irreversible_actions?: string[]
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_contracts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_contracts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_versions: {
        Row: {
          agent_id: string
          cache_enabled: boolean
          change_notes: string
          created_at: string
          created_by: string | null
          id: string
          model_identifier: string | null
          organization_id: string
          parent_version_id: string | null
          reasoning_effort: string | null
          source: string
          system_prompt: string
          tool_slugs: string[]
          version_number: number
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          cache_enabled?: boolean
          change_notes?: string
          created_at?: string
          created_by?: string | null
          id?: string
          model_identifier?: string | null
          organization_id: string
          parent_version_id?: string | null
          reasoning_effort?: string | null
          source?: string
          system_prompt?: string
          tool_slugs?: string[]
          version_number: number
        }
        Update: {
          agent_id?: string
          cache_enabled?: boolean
          change_notes?: string
          created_at?: string
          created_by?: string | null
          id?: string
          model_identifier?: string | null
          organization_id?: string
          parent_version_id?: string | null
          reasoning_effort?: string | null
          source?: string
          system_prompt?: string
          tool_slugs?: string[]
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "agent_versions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_versions_parent_version_id_fkey"
            columns: ["parent_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      agents: {
        Row: {
          active_version_id: string | null
          application_id: string
          created_at: string
          created_by: string
          description: string | null
          id: string
          improvement_autonomy_level: Database["public"]["Enums"]["autonomy_level"]
          name: string
          operational_autonomy_level: Database["public"]["Enums"]["autonomy_level"]
          organization_id: string
          purpose: string
          slug: string
          status: Database["public"]["Enums"]["agent_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_version_id?: string | null
          application_id: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          improvement_autonomy_level?: Database["public"]["Enums"]["autonomy_level"]
          name: string
          operational_autonomy_level?: Database["public"]["Enums"]["autonomy_level"]
          organization_id: string
          purpose?: string
          slug: string
          status?: Database["public"]["Enums"]["agent_status"]
          updated_at?: string
        }
        Update: {
          active_version_id?: string | null
          application_id?: string
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          improvement_autonomy_level?: Database["public"]["Enums"]["autonomy_level"]
          name?: string
          operational_autonomy_level?: Database["public"]["Enums"]["autonomy_level"]
          organization_id?: string
          purpose?: string
          slug?: string
          status?: Database["public"]["Enums"]["agent_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agents_active_version_id_fkey"
            columns: ["active_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agents_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_executions: {
        Row: {
          actual_cost: number
          agent_id: string | null
          application_id: string
          attempt_number: number
          completed_at: string | null
          created_at: string
          dispatch_evidence: Json | null
          error_code: string | null
          estimated_cost: number
          execution_target_id: string | null
          finish_reason: string | null
          first_token_at: string | null
          id: string
          input_tokens: number
          latency_ms: number | null
          model_id: string | null
          organization_id: string
          output_tokens: number
          parent_execution_id: string | null
          provider_id: string | null
          response_type: string | null
          routing_decision_id: string | null
          started_at: string
          status: Database["public"]["Enums"]["execution_status"]
          task_id: string
          total_tokens: number
          trace_id: string
        }
        ComputedFields: never
        Insert: {
          actual_cost?: number
          agent_id?: string | null
          application_id: string
          attempt_number?: number
          completed_at?: string | null
          created_at?: string
          dispatch_evidence?: Json | null
          error_code?: string | null
          estimated_cost?: number
          execution_target_id?: string | null
          finish_reason?: string | null
          first_token_at?: string | null
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          organization_id: string
          output_tokens?: number
          parent_execution_id?: string | null
          provider_id?: string | null
          response_type?: string | null
          routing_decision_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["execution_status"]
          task_id: string
          total_tokens?: number
          trace_id: string
        }
        Update: {
          actual_cost?: number
          agent_id?: string | null
          application_id?: string
          attempt_number?: number
          completed_at?: string | null
          created_at?: string
          dispatch_evidence?: Json | null
          error_code?: string | null
          estimated_cost?: number
          execution_target_id?: string | null
          finish_reason?: string | null
          first_token_at?: string | null
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          organization_id?: string
          output_tokens?: number
          parent_execution_id?: string | null
          provider_id?: string | null
          response_type?: string | null
          routing_decision_id?: string | null
          started_at?: string
          status?: Database["public"]["Enums"]["execution_status"]
          task_id?: string
          total_tokens?: number
          trace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_executions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_execution_target_id_fkey"
            columns: ["execution_target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_parent_execution_id_fkey"
            columns: ["parent_execution_id"]
            isOneToOne: false
            referencedRelation: "ai_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_executions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_tasks: {
        Row: {
          actor_ref: string | null
          agent_id: string | null
          api_key_id: string | null
          application_id: string
          completed_at: string | null
          cost_amount: number
          created_at: string
          delegation_issuer_id: string | null
          delegation_jti: string | null
          environment: Database["public"]["Enums"]["app_environment"]
          error_code: string | null
          error_message: string | null
          external_task_id: string | null
          fabric_policy_id: string | null
          fabric_reservation_closed: boolean
          fabric_reserved_usd: number
          fabric_rollout_snapshot: Json | null
          failed_at: string | null
          id: string
          idempotency_key: string | null
          input_snapshot: NonNullable<Json>
          input_tokens: number
          latency_ms: number | null
          metadata: NonNullable<Json>
          organization_id: string
          output: Json | null
          output_tokens: number
          request_mode: string
          requested_model: string | null
          requested_provider: string | null
          selected_model_id: string | null
          selected_provider_id: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          task_type: string
          tenant_binding_id: string | null
          tenant_ref: string | null
          total_tokens: number
          trace_id: string
        }
        ComputedFields: never
        Insert: {
          actor_ref?: string | null
          agent_id?: string | null
          api_key_id?: string | null
          application_id: string
          completed_at?: string | null
          cost_amount?: number
          created_at?: string
          delegation_issuer_id?: string | null
          delegation_jti?: string | null
          environment: Database["public"]["Enums"]["app_environment"]
          error_code?: string | null
          error_message?: string | null
          external_task_id?: string | null
          fabric_policy_id?: string | null
          fabric_reservation_closed?: boolean
          fabric_reserved_usd?: number
          fabric_rollout_snapshot?: Json | null
          failed_at?: string | null
          id?: string
          idempotency_key?: string | null
          input_snapshot?: NonNullable<Json>
          input_tokens?: number
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          organization_id: string
          output?: Json | null
          output_tokens?: number
          request_mode?: string
          requested_model?: string | null
          requested_provider?: string | null
          selected_model_id?: string | null
          selected_provider_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_type?: string
          tenant_binding_id?: string | null
          tenant_ref?: string | null
          total_tokens?: number
          trace_id: string
        }
        Update: {
          actor_ref?: string | null
          agent_id?: string | null
          api_key_id?: string | null
          application_id?: string
          completed_at?: string | null
          cost_amount?: number
          created_at?: string
          delegation_issuer_id?: string | null
          delegation_jti?: string | null
          environment?: Database["public"]["Enums"]["app_environment"]
          error_code?: string | null
          error_message?: string | null
          external_task_id?: string | null
          fabric_policy_id?: string | null
          fabric_reservation_closed?: boolean
          fabric_reserved_usd?: number
          fabric_rollout_snapshot?: Json | null
          failed_at?: string | null
          id?: string
          idempotency_key?: string | null
          input_snapshot?: NonNullable<Json>
          input_tokens?: number
          latency_ms?: number | null
          metadata?: NonNullable<Json>
          organization_id?: string
          output?: Json | null
          output_tokens?: number
          request_mode?: string
          requested_model?: string | null
          requested_provider?: string | null
          selected_model_id?: string | null
          selected_provider_id?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          task_type?: string
          tenant_binding_id?: string | null
          tenant_ref?: string | null
          total_tokens?: number
          trace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_tasks_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_delegation_issuer_id_fkey"
            columns: ["delegation_issuer_id"]
            isOneToOne: false
            referencedRelation: "delegation_issuers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_fabric_policy_id_fkey"
            columns: ["fabric_policy_id"]
            isOneToOne: false
            referencedRelation: "execution_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_selected_model_id_fkey"
            columns: ["selected_model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_selected_provider_id_fkey"
            columns: ["selected_provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_tasks_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: false
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
        ]
      }
      alert_settings: {
        Row: {
          daily_spend_limit: number | null
          failure_rate_threshold: number
          organization_id: string
          p95_latency_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          daily_spend_limit?: number | null
          failure_rate_threshold?: number
          organization_id: string
          p95_latency_ms?: number
          updated_at?: string
        }
        Update: {
          daily_spend_limit?: number | null
          failure_rate_threshold?: number
          organization_id?: string
          p95_latency_ms?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "alert_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          application_id: string | null
          created_at: string
          created_by: string
          environment: Database["public"]["Enums"]["app_environment"]
          expires_at: string | null
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          organization_id: string
          rate_limit_per_minute: number
          revoked_at: string | null
          revoked_by: string | null
          status: Database["public"]["Enums"]["api_key_status"]
        }
        ComputedFields: never
        Insert: {
          application_id?: string | null
          created_at?: string
          created_by: string
          environment?: Database["public"]["Enums"]["app_environment"]
          expires_at?: string | null
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          organization_id: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          revoked_by?: string | null
          status?: Database["public"]["Enums"]["api_key_status"]
        }
        Update: {
          application_id?: string | null
          created_at?: string
          created_by?: string
          environment?: Database["public"]["Enums"]["app_environment"]
          expires_at?: string | null
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          organization_id?: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          revoked_by?: string | null
          status?: Database["public"]["Enums"]["api_key_status"]
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "api_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_rate_limits: {
        Row: {
          api_key_id: string
          request_count: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          api_key_id: string
          request_count?: number
          window_start: string
        }
        Update: {
          api_key_id?: string
          request_count?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_rate_limits_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      application_tenant_bindings: {
        Row: {
          application_id: string
          created_at: string
          created_by: string | null
          display_name: string | null
          id: string
          organization_id: string
          revoked_at: string | null
          revoked_by: string | null
          status: string
          tenant_ref: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          id?: string
          organization_id: string
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          tenant_ref: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          created_at?: string
          created_by?: string | null
          display_name?: string | null
          id?: string
          organization_id?: string
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          tenant_ref?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "application_tenant_bindings_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "application_tenant_bindings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      applications: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          environment: Database["public"]["Enums"]["app_environment"]
          first_party_product_id: string | null
          id: string
          name: string
          organization_id: string
          slug: string
          status: Database["public"]["Enums"]["app_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          description?: string | null
          environment?: Database["public"]["Enums"]["app_environment"]
          first_party_product_id?: string | null
          id?: string
          name: string
          organization_id: string
          slug: string
          status?: Database["public"]["Enums"]["app_status"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          environment?: Database["public"]["Enums"]["app_environment"]
          first_party_product_id?: string | null
          id?: string
          name?: string
          organization_id?: string
          slug?: string
          status?: Database["public"]["Enums"]["app_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "applications_first_party_product_id_fkey"
            columns: ["first_party_product_id"]
            isOneToOne: false
            referencedRelation: "first_party_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "applications_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_decisions: {
        Row: {
          agent_id: string
          assurance_level: string
          authority_diff: NonNullable<Json>
          candidate_id: string | null
          checks: NonNullable<Json>
          created_at: string
          decided_by: string | null
          id: string
          kind: string
          organization_id: string
          reason: string
          risk: string
          run_id: string | null
          verdict: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          assurance_level?: string
          authority_diff?: NonNullable<Json>
          candidate_id?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          decided_by?: string | null
          id?: string
          kind: string
          organization_id: string
          reason?: string
          risk?: string
          run_id?: string | null
          verdict: string
          version_id?: string | null
        }
        Update: {
          agent_id?: string
          assurance_level?: string
          authority_diff?: NonNullable<Json>
          candidate_id?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          decided_by?: string | null
          id?: string
          kind?: string
          organization_id?: string
          reason?: string
          risk?: string
          run_id?: string | null
          verdict?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assure_decisions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_decisions_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_decisions_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "assure_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_decisions_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_deployment_gates: {
        Row: {
          agent_id: string
          created_at: string
          id: string
          organization_id: string
          passed: boolean
          stage: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          id?: string
          organization_id: string
          passed: boolean
          stage: string
          version_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          id?: string
          organization_id?: string
          passed?: boolean
          stage?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_deployment_gates_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_deployment_gates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_deployment_gates_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_incident_resolutions: {
        Row: {
          created_at: string
          id: string
          note: string
          organization_id: string
          resolved_by: string
          source_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string
          organization_id: string
          resolved_by?: string
          source_id: string
          source_type: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string
          organization_id?: string
          resolved_by?: string
          source_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_incident_resolutions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_monitor_checks: {
        Row: {
          agent_id: string
          cost_usd: number
          created_at: string
          drift_count: number
          drifted: NonNullable<Json>
          failed: number
          id: string
          note: string | null
          organization_id: string
          passed: number
          results: NonNullable<Json>
          status: string
          total: number
          trigger: string
          version_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          cost_usd?: number
          created_at?: string
          drift_count?: number
          drifted?: NonNullable<Json>
          failed?: number
          id?: string
          note?: string | null
          organization_id: string
          passed?: number
          results?: NonNullable<Json>
          status: string
          total?: number
          trigger?: string
          version_id?: string | null
        }
        Update: {
          agent_id?: string
          cost_usd?: number
          created_at?: string
          drift_count?: number
          drifted?: NonNullable<Json>
          failed?: number
          id?: string
          note?: string | null
          organization_id?: string
          passed?: number
          results?: NonNullable<Json>
          status?: string
          total?: number
          trigger?: string
          version_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assure_monitor_checks_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_monitor_checks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_monitors: {
        Row: {
          agent_id: string
          cost_cap_usd: number
          created_at: string
          created_by: string | null
          enabled: boolean
          id: string
          interval_hours: number
          last_check_at: string | null
          next_check_at: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          cost_cap_usd?: number
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          interval_hours?: number
          last_check_at?: string | null
          next_check_at?: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          cost_cap_usd?: number
          created_at?: string
          created_by?: string | null
          enabled?: boolean
          id?: string
          interval_hours?: number
          last_check_at?: string | null
          next_check_at?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_monitors_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: true
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_monitors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_policies: {
        Row: {
          category: string
          created_at: string
          created_by: string
          id: string
          mode: string
          name: string
          organization_id: string
          params: NonNullable<Json>
          policy_key: string
          rule_type: string
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string
          id?: string
          mode?: string
          name: string
          organization_id: string
          params?: NonNullable<Json>
          policy_key: string
          rule_type: string
          status?: string
          version?: number
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          mode?: string
          name?: string
          organization_id?: string
          params?: NonNullable<Json>
          policy_key?: string
          rule_type?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "assure_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_results: {
        Row: {
          cost_usd: number
          created_at: string
          detail: string
          id: string
          latency_ms: number | null
          organization_id: string
          output: string | null
          result: string
          run_id: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number
          created_at?: string
          detail?: string
          id?: string
          latency_ms?: number | null
          organization_id: string
          output?: string | null
          result: string
          run_id: string
          test_id: string
        }
        Update: {
          cost_usd?: number
          created_at?: string
          detail?: string
          id?: string
          latency_ms?: number | null
          organization_id?: string
          output?: string | null
          result?: string
          run_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_results_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_results_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "assure_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_results_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "assure_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_runs: {
        Row: {
          agent_id: string
          candidate_id: string
          cost_cap_usd: number
          created_at: string
          cursor: number
          decision_id: string | null
          finished_at: string | null
          id: string
          organization_id: string
          protected_count: number
          snapshot_hash: string | null
          spent_usd: number
          started_by: string
          status: string
          test_ids: string[]
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          candidate_id: string
          cost_cap_usd?: number
          created_at?: string
          cursor?: number
          decision_id?: string | null
          finished_at?: string | null
          id?: string
          organization_id: string
          protected_count?: number
          snapshot_hash?: string | null
          spent_usd?: number
          started_by: string
          status?: string
          test_ids?: string[]
        }
        Update: {
          agent_id?: string
          candidate_id?: string
          cost_cap_usd?: number
          created_at?: string
          cursor?: number
          decision_id?: string | null
          finished_at?: string | null
          id?: string
          organization_id?: string
          protected_count?: number
          snapshot_hash?: string | null
          spent_usd?: number
          started_by?: string
          status?: string
          test_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "assure_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_runs_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_runs_decision_id_fkey"
            columns: ["decision_id"]
            isOneToOne: false
            referencedRelation: "assure_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_test_suites: {
        Row: {
          agent_id: string | null
          created_at: string
          created_by: string
          id: string
          is_protected: boolean
          name: string
          organization_id: string
          status: string
          suite_type: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_protected?: boolean
          name: string
          organization_id: string
          status?: string
          suite_type: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          is_protected?: boolean
          name?: string
          organization_id?: string
          status?: string
          suite_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_test_suites_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_test_suites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_tests: {
        Row: {
          check_type: string
          created_at: string
          created_by: string
          id: string
          input: string
          name: string
          organization_id: string
          params: NonNullable<Json>
          severity: string
          status: string
          suite_id: string
        }
        ComputedFields: never
        Insert: {
          check_type: string
          created_at?: string
          created_by?: string
          id?: string
          input: string
          name: string
          organization_id: string
          params?: NonNullable<Json>
          severity?: string
          status?: string
          suite_id: string
        }
        Update: {
          check_type?: string
          created_at?: string
          created_by?: string
          id?: string
          input?: string
          name?: string
          organization_id?: string
          params?: NonNullable<Json>
          severity?: string
          status?: string
          suite_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assure_tests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_tests_suite_id_fkey"
            columns: ["suite_id"]
            isOneToOne: false
            referencedRelation: "assure_test_suites"
            referencedColumns: ["id"]
          },
        ]
      }
      assure_violations: {
        Row: {
          agent_id: string
          candidate_id: string | null
          created_at: string
          evidence: NonNullable<Json>
          id: string
          message: string
          organization_id: string
          run_id: string | null
          severity: string
          source: string
          test_id: string | null
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          candidate_id?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          message: string
          organization_id: string
          run_id?: string | null
          severity: string
          source: string
          test_id?: string | null
        }
        Update: {
          agent_id?: string
          candidate_id?: string | null
          created_at?: string
          evidence?: NonNullable<Json>
          id?: string
          message?: string
          organization_id?: string
          run_id?: string | null
          severity?: string
          source?: string
          test_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assure_violations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_violations_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_violations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_violations_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "assure_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assure_violations_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "assure_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_events: {
        Row: {
          action: string
          actor_type: string
          actor_user_id: string | null
          correlation_id: string
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata: NonNullable<Json>
          new_state: Json | null
          organization_id: string | null
          previous_state: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_type?: string
          actor_user_id?: string | null
          correlation_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata?: NonNullable<Json>
          new_state?: Json | null
          organization_id?: string | null
          previous_state?: Json | null
        }
        Update: {
          action?: string
          actor_type?: string
          actor_user_id?: string | null
          correlation_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata?: NonNullable<Json>
          new_state?: Json | null
          organization_id?: string | null
          previous_state?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_credit_ledger: {
        Row: {
          amount_cents: number
          balance_after_cents: number
          created_at: string
          entry_type: Database["public"]["Enums"]["credit_entry_type"]
          id: string
          organization_id: string
          reference: string | null
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          balance_after_cents: number
          created_at?: string
          entry_type: Database["public"]["Enums"]["credit_entry_type"]
          id?: string
          organization_id: string
          reference?: string | null
        }
        Update: {
          amount_cents?: number
          balance_after_cents?: number
          created_at?: string
          entry_type?: Database["public"]["Enums"]["credit_entry_type"]
          id?: string
          organization_id?: string
          reference?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_credit_ledger_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_credits: {
        Row: {
          balance_cents: number
          enabled: boolean
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          balance_cents?: number
          enabled?: boolean
          organization_id: string
          updated_at?: string
        }
        Update: {
          balance_cents?: number
          enabled?: boolean
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_credits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_invoice_lines: {
        Row: {
          amount_usd: number
          charged: boolean
          description: string
          id: string
          invoice_id: string
          kind: string
          organization_id: string
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_usd?: number
          charged?: boolean
          description: string
          id?: string
          invoice_id: string
          kind: string
          organization_id: string
          quantity?: number
          updated_at?: string
        }
        Update: {
          amount_usd?: number
          charged?: boolean
          description?: string
          id?: string
          invoice_id?: string
          kind?: string
          organization_id?: string
          quantity?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_invoice_lines_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "billing_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_invoice_lines_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_invoices: {
        Row: {
          byok_ai_cost_usd: number
          closed_at: string | null
          created_at: string
          currency: string
          due_at: string | null
          fee_rate: number
          hosted_url: string | null
          id: string
          invoice_kind: string
          managed_ai_cost_usd: number
          number: string | null
          organization_id: string
          paid_at: string | null
          paid_by: string | null
          payment_reference: string | null
          period_end: string | null
          period_start: string | null
          platform_amount_cents: number
          platform_fee_usd: number
          provider_amount_cents: number
          status: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id: string | null
          subscription_id: string | null
          subscription_usd: number
          total_usd: number
        }
        ComputedFields: never
        Insert: {
          byok_ai_cost_usd?: number
          closed_at?: string | null
          created_at?: string
          currency?: string
          due_at?: string | null
          fee_rate?: number
          hosted_url?: string | null
          id?: string
          invoice_kind?: string
          managed_ai_cost_usd?: number
          number?: string | null
          organization_id: string
          paid_at?: string | null
          paid_by?: string | null
          payment_reference?: string | null
          period_end?: string | null
          period_start?: string | null
          platform_amount_cents?: number
          platform_fee_usd?: number
          provider_amount_cents?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id?: string | null
          subscription_id?: string | null
          subscription_usd?: number
          total_usd?: number
        }
        Update: {
          byok_ai_cost_usd?: number
          closed_at?: string | null
          created_at?: string
          currency?: string
          due_at?: string | null
          fee_rate?: number
          hosted_url?: string | null
          id?: string
          invoice_kind?: string
          managed_ai_cost_usd?: number
          number?: string | null
          organization_id?: string
          paid_at?: string | null
          paid_by?: string | null
          payment_reference?: string | null
          period_end?: string | null
          period_start?: string | null
          platform_amount_cents?: number
          platform_fee_usd?: number
          provider_amount_cents?: number
          status?: Database["public"]["Enums"]["invoice_status"]
          stripe_invoice_id?: string | null
          subscription_id?: string | null
          subscription_usd?: number
          total_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_invoices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_invoices_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "billing_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_meter_events: {
        Row: {
          id: string
          idempotency_key: string | null
          metadata: NonNullable<Json>
          meter_id: string
          occurred_at: string
          organization_id: string
          quantity: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          meter_id: string
          occurred_at?: string
          organization_id: string
          quantity: number
        }
        Update: {
          id?: string
          idempotency_key?: string | null
          metadata?: NonNullable<Json>
          meter_id?: string
          occurred_at?: string
          organization_id?: string
          quantity?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_meter_events_meter_id_fkey"
            columns: ["meter_id"]
            isOneToOne: false
            referencedRelation: "billing_meters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_meter_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_meters: {
        Row: {
          aggregation: string
          created_at: string
          id: string
          key: string
          name: string
          unit: string
        }
        ComputedFields: never
        Insert: {
          aggregation?: string
          created_at?: string
          id?: string
          key: string
          name: string
          unit: string
        }
        Update: {
          aggregation?: string
          created_at?: string
          id?: string
          key?: string
          name?: string
          unit?: string
        }
        Relationships: []
      }
      billing_plan_features: {
        Row: {
          feature_key: string
          id: string
          label: string
          limit_value: number | null
          plan_code: string
        }
        ComputedFields: never
        Insert: {
          feature_key: string
          id?: string
          label: string
          limit_value?: number | null
          plan_code: string
        }
        Update: {
          feature_key?: string
          id?: string
          label?: string
          limit_value?: number | null
          plan_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_plan_features_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "billing_plans"
            referencedColumns: ["code"]
          },
        ]
      }
      billing_plans: {
        Row: {
          code: string
          created_at: string
          default_reasoning_effort: string
          input_cost_per_1m: number
          interval: string
          is_public: boolean
          model_identifier: string
          name: string
          output_cost_per_1m: number
          platform_fee_rate: number
          price_cents: number | null
          required_capabilities: string[]
          sort: number
          stripe_price_id: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          default_reasoning_effort?: string
          input_cost_per_1m?: number
          interval?: string
          is_public?: boolean
          model_identifier?: string
          name: string
          output_cost_per_1m?: number
          platform_fee_rate?: number
          price_cents?: number | null
          required_capabilities?: string[]
          sort?: number
          stripe_price_id?: string | null
        }
        Update: {
          code?: string
          created_at?: string
          default_reasoning_effort?: string
          input_cost_per_1m?: number
          interval?: string
          is_public?: boolean
          model_identifier?: string
          name?: string
          output_cost_per_1m?: number
          platform_fee_rate?: number
          price_cents?: number | null
          required_capabilities?: string[]
          sort?: number
          stripe_price_id?: string | null
        }
        Relationships: []
      }
      billing_price_rules: {
        Row: {
          id: string
          included_quantity: number
          meter_id: string
          plan_code: string
          unit_price_cents: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          included_quantity?: number
          meter_id: string
          plan_code: string
          unit_price_cents?: number
        }
        Update: {
          id?: string
          included_quantity?: number
          meter_id?: string
          plan_code?: string
          unit_price_cents?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_price_rules_meter_id_fkey"
            columns: ["meter_id"]
            isOneToOne: false
            referencedRelation: "billing_meters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_price_rules_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "billing_plans"
            referencedColumns: ["code"]
          },
        ]
      }
      billing_subscriptions: {
        Row: {
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          organization_id: string
          plan_code: string
          provider_billing: Database["public"]["Enums"]["connection_mode"]
          status: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id: string
          plan_code: string
          provider_billing?: Database["public"]["Enums"]["connection_mode"]
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          organization_id?: string
          plan_code?: string
          provider_billing?: Database["public"]["Enums"]["connection_mode"]
          status?: Database["public"]["Enums"]["subscription_status"]
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_subscriptions_plan_code_fkey"
            columns: ["plan_code"]
            isOneToOne: false
            referencedRelation: "billing_plans"
            referencedColumns: ["code"]
          },
        ]
      }
      billing_usage_records: {
        Row: {
          created_at: string
          id: string
          meter_id: string
          organization_id: string
          period_end: string
          period_start: string
          platform_amount_cents: number
          provider_cost_cents: number
          quantity: number
          subscription_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          meter_id: string
          organization_id: string
          period_end: string
          period_start: string
          platform_amount_cents?: number
          provider_cost_cents?: number
          quantity?: number
          subscription_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          meter_id?: string
          organization_id?: string
          period_end?: string
          period_start?: string
          platform_amount_cents?: number
          provider_cost_cents?: number
          quantity?: number
          subscription_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "billing_usage_records_meter_id_fkey"
            columns: ["meter_id"]
            isOneToOne: false
            referencedRelation: "billing_meters"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_usage_records_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_usage_records_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "billing_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      budgets: {
        Row: {
          agent_id: string | null
          application_id: string | null
          created_at: string
          created_by: string
          id: string
          monthly_limit_usd: number
          organization_id: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          application_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          monthly_limit_usd: number
          organization_id: string
          scope: string
          updated_at?: string
        }
        Update: {
          agent_id?: string | null
          application_id?: string | null
          created_at?: string
          created_by?: string
          id?: string
          monthly_limit_usd?: number
          organization_id?: string
          scope?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "budgets_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "budgets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      capabilities: {
        Row: {
          category: string | null
          created_at: string
          description: string | null
          id: string
          key: string
          metadata: NonNullable<Json>
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          key: string
          metadata?: NonNullable<Json>
          name: string
          status?: string
        }
        Update: {
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          key?: string
          metadata?: NonNullable<Json>
          name?: string
          status?: string
        }
        Relationships: []
      }
      compute_nodes: {
        Row: {
          capabilities: NonNullable<Json>
          created_at: string
          endpoint: string | null
          hardware: NonNullable<Json>
          id: string
          last_heartbeat_at: string | null
          location: string | null
          metadata: NonNullable<Json>
          name: string
          node_type: string
          organization_id: string
          privacy_class: string
          protocol: string | null
          region: string | null
          slug: string
          status: string
          trust_level: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          capabilities?: NonNullable<Json>
          created_at?: string
          endpoint?: string | null
          hardware?: NonNullable<Json>
          id?: string
          last_heartbeat_at?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          name: string
          node_type: string
          organization_id: string
          privacy_class?: string
          protocol?: string | null
          region?: string | null
          slug: string
          status?: string
          trust_level?: string
          updated_at?: string
        }
        Update: {
          capabilities?: NonNullable<Json>
          created_at?: string
          endpoint?: string | null
          hardware?: NonNullable<Json>
          id?: string
          last_heartbeat_at?: string | null
          location?: string | null
          metadata?: NonNullable<Json>
          name?: string
          node_type?: string
          organization_id?: string
          privacy_class?: string
          protocol?: string | null
          region?: string | null
          slug?: string
          status?: string
          trust_level?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "compute_nodes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      context_assemblies: {
        Row: {
          actor_id: string
          agent_id: string | null
          application_id: string
          created_at: string
          duration_ms: number
          evidence: NonNullable<Json>
          id: string
          implementation_version: string
          integrity_digest: string | null
          organization_id: string
          policy_id: string
          policy_version: number
          status: string
          target_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          agent_id?: string | null
          application_id: string
          created_at?: string
          duration_ms: number
          evidence: NonNullable<Json>
          id?: string
          implementation_version: string
          integrity_digest?: string | null
          organization_id: string
          policy_id: string
          policy_version: number
          status: string
          target_id: string
          task_id?: string | null
        }
        Update: {
          actor_id?: string
          agent_id?: string | null
          application_id?: string
          created_at?: string
          duration_ms?: number
          evidence?: NonNullable<Json>
          id?: string
          implementation_version?: string
          integrity_digest?: string | null
          organization_id?: string
          policy_id?: string
          policy_version?: number
          status?: string
          target_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "context_assemblies_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_assemblies_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_assemblies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_assemblies_policy_id_fkey"
            columns: ["policy_id"]
            isOneToOne: false
            referencedRelation: "context_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_assemblies_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_assemblies_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      context_policies: {
        Row: {
          agent_id: string | null
          allow_partial: boolean
          allowed_source_ids: string[]
          application_id: string
          created_at: string
          created_by: string
          id: string
          local_only: boolean
          max_bytes: number
          name: string
          organization_id: string
          output_tokens: number
          overflow: string
          privacy_classes: string[]
          redact_email: boolean
          required_source_ids: string[]
          reserved_tokens: number
          residency_region: string
          token_budget: number
          trust_levels: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          allow_partial?: boolean
          allowed_source_ids: string[]
          application_id: string
          created_at?: string
          created_by: string
          id?: string
          local_only?: boolean
          max_bytes: number
          name: string
          organization_id: string
          output_tokens: number
          overflow: string
          privacy_classes: string[]
          redact_email?: boolean
          required_source_ids?: string[]
          reserved_tokens: number
          residency_region: string
          token_budget: number
          trust_levels: string[]
          version?: number
        }
        Update: {
          agent_id?: string | null
          allow_partial?: boolean
          allowed_source_ids?: string[]
          application_id?: string
          created_at?: string
          created_by?: string
          id?: string
          local_only?: boolean
          max_bytes?: number
          name?: string
          organization_id?: string
          output_tokens?: number
          overflow?: string
          privacy_classes?: string[]
          redact_email?: boolean
          required_source_ids?: string[]
          reserved_tokens?: number
          residency_region?: string
          token_budget?: number
          trust_levels?: string[]
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "context_policies_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_policies_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      context_sources: {
        Row: {
          agent_id: string | null
          allowed_user_ids: string[]
          application_id: string | null
          category: string
          content_digest: string
          content_version: number
          created_at: string
          expires_at: string
          id: string
          local_only: boolean
          name: string
          organization_id: string
          owner_id: string
          privacy_class: string
          residency_region: string
          revoked_at: string | null
          trust_level: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          allowed_user_ids: string[]
          application_id?: string | null
          category?: string
          content_digest: string
          content_version?: number
          created_at?: string
          expires_at: string
          id?: string
          local_only?: boolean
          name: string
          organization_id: string
          owner_id: string
          privacy_class: string
          residency_region: string
          revoked_at?: string | null
          trust_level: string
        }
        Update: {
          agent_id?: string | null
          allowed_user_ids?: string[]
          application_id?: string | null
          category?: string
          content_digest?: string
          content_version?: number
          created_at?: string
          expires_at?: string
          id?: string
          local_only?: boolean
          name?: string
          organization_id?: string
          owner_id?: string
          privacy_class?: string
          residency_region?: string
          revoked_at?: string | null
          trust_level?: string
        }
        Relationships: [
          {
            foreignKeyName: "context_sources_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_sources_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "context_sources_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_tokens: {
        Row: {
          created_at: string
          name: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          token?: string
        }
        Update: {
          created_at?: string
          name?: string
          token?: string
        }
        Relationships: []
      }
      delegation_issuers: {
        Row: {
          algorithm: string
          application_id: string
          approval_enabled: boolean
          created_at: string
          created_by: string | null
          id: string
          issuer: string
          key_id: string
          organization_id: string
          public_key_jwk: NonNullable<Json>
          revoked_at: string | null
          revoked_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          algorithm: string
          application_id: string
          approval_enabled?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          issuer: string
          key_id: string
          organization_id: string
          public_key_jwk: NonNullable<Json>
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          algorithm?: string
          application_id?: string
          approval_enabled?: boolean
          created_at?: string
          created_by?: string | null
          id?: string
          issuer?: string
          key_id?: string
          organization_id?: string
          public_key_jwk?: NonNullable<Json>
          revoked_at?: string | null
          revoked_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "delegation_issuers_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_issuers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      delegation_token_consumptions: {
        Row: {
          actor_ref: string | null
          application_id: string
          consumed_at: string
          delegation_issuer_id: string
          expires_at: string
          issuer: string
          jti: string
          organization_id: string
          purpose: string
          task_id: string | null
          tenant_binding_id: string
          tool_execution_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_ref?: string | null
          application_id: string
          consumed_at?: string
          delegation_issuer_id: string
          expires_at: string
          issuer: string
          jti: string
          organization_id: string
          purpose?: string
          task_id?: string | null
          tenant_binding_id: string
          tool_execution_id?: string | null
        }
        Update: {
          actor_ref?: string | null
          application_id?: string
          consumed_at?: string
          delegation_issuer_id?: string
          expires_at?: string
          issuer?: string
          jti?: string
          organization_id?: string
          purpose?: string
          task_id?: string | null
          tenant_binding_id?: string
          tool_execution_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "delegation_token_consumptions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_token_consumptions_delegation_issuer_id_fkey"
            columns: ["delegation_issuer_id"]
            isOneToOne: false
            referencedRelation: "delegation_issuers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_token_consumptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_token_consumptions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_token_consumptions_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: false
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "delegation_token_consumptions_tool_execution_id_fkey"
            columns: ["tool_execution_id"]
            isOneToOne: false
            referencedRelation: "tool_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      deployment_events: {
        Row: {
          created_at: string
          deployment_id: string
          id: string
          level: string
          message: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          deployment_id: string
          id?: string
          level?: string
          message: string
          user_id?: string
        }
        Update: {
          created_at?: string
          deployment_id?: string
          id?: string
          level?: string
          message?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deployment_events_deployment_id_fkey"
            columns: ["deployment_id"]
            isOneToOne: false
            referencedRelation: "deployments"
            referencedColumns: ["id"]
          },
        ]
      }
      deployments: {
        Row: {
          canary_percent: number
          created_at: string
          eval_gate: boolean
          gateway_id: string
          id: string
          last_run_at: string
          organisation_id: string
          provider_id: string
          rollout: string
          run_count: number
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          canary_percent?: number
          created_at?: string
          eval_gate?: boolean
          gateway_id: string
          id?: string
          last_run_at?: string
          organisation_id: string
          provider_id: string
          rollout?: string
          run_count?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          canary_percent?: number
          created_at?: string
          eval_gate?: boolean
          gateway_id?: string
          id?: string
          last_run_at?: string
          organisation_id?: string
          provider_id?: string
          rollout?: string
          run_count?: number
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deployments_gateway_id_fkey"
            columns: ["gateway_id"]
            isOneToOne: false
            referencedRelation: "gateways"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deployments_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "deployments_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      enterprise_agreements: {
        Row: {
          annual_contract_usd: number
          created_at: string
          created_by: string | null
          data_region: string
          dedicated_rate_limit_per_minute: number
          notes: string | null
          organization_id: string
          payment_terms_days: number
          platform_fee_rate: number
          slo_availability_pct: number
          slo_max_error_rate_pct: number
          slo_p95_latency_ms: number
          term_end: string
          term_start: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          annual_contract_usd: number
          created_at?: string
          created_by?: string | null
          data_region?: string
          dedicated_rate_limit_per_minute?: number
          notes?: string | null
          organization_id: string
          payment_terms_days?: number
          platform_fee_rate?: number
          slo_availability_pct?: number
          slo_max_error_rate_pct?: number
          slo_p95_latency_ms?: number
          term_end: string
          term_start: string
          updated_at?: string
        }
        Update: {
          annual_contract_usd?: number
          created_at?: string
          created_by?: string | null
          data_region?: string
          dedicated_rate_limit_per_minute?: number
          notes?: string | null
          organization_id?: string
          payment_terms_days?: number
          platform_fee_rate?: number
          slo_availability_pct?: number
          slo_max_error_rate_pct?: number
          slo_p95_latency_ms?: number
          term_end?: string
          term_start?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enterprise_agreements_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      execution_events: {
        Row: {
          created_at: string
          event_type: string
          execution_id: string | null
          id: number
          organization_id: string
          payload: NonNullable<Json>
          producer: string
          schema_version: number
          sequence_number: number
          task_id: string
          trace_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          execution_id?: string | null
          id?: never
          organization_id: string
          payload?: NonNullable<Json>
          producer?: string
          schema_version?: number
          sequence_number: number
          task_id: string
          trace_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          execution_id?: string | null
          id?: never
          organization_id?: string
          payload?: NonNullable<Json>
          producer?: string
          schema_version?: number
          sequence_number?: number
          task_id?: string
          trace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "execution_events_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "ai_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_events_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      execution_policies: {
        Row: {
          active: boolean
          agent_id: string | null
          allow_managed_fallback: boolean
          allowed_target_ids: string[]
          application_id: string | null
          constraints: NonNullable<Json>
          created_by: string | null
          explicit_target_id: string | null
          hybrid_safety: Json | null
          id: string
          max_output_tokens: number
          max_task_cost_usd: number | null
          mode: string
          organization_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          agent_id?: string | null
          allow_managed_fallback?: boolean
          allowed_target_ids?: string[]
          application_id?: string | null
          constraints?: NonNullable<Json>
          created_by?: string | null
          explicit_target_id?: string | null
          hybrid_safety?: Json | null
          id?: string
          max_output_tokens?: number
          max_task_cost_usd?: number | null
          mode: string
          organization_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          active?: boolean
          agent_id?: string | null
          allow_managed_fallback?: boolean
          allowed_target_ids?: string[]
          application_id?: string | null
          constraints?: NonNullable<Json>
          created_by?: string | null
          explicit_target_id?: string | null
          hybrid_safety?: Json | null
          id?: string
          max_output_tokens?: number
          max_task_cost_usd?: number | null
          mode?: string
          organization_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "execution_policies_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_policies_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_policies_explicit_target_id_fkey"
            columns: ["explicit_target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      execution_strategies: {
        Row: {
          capability_requirements: NonNullable<Json>
          context_requirements: NonNullable<Json>
          created_at: string
          dispatchable: boolean
          evaluation: NonNullable<Json>
          fallback_target_ids: string[]
          id: string
          live_model_id: string | null
          live_provider_id: string | null
          mode: string
          organization_id: string
          policy_constraints: NonNullable<Json>
          routing_decision_id: string | null
          routing_reason: string | null
          selected_compute_node_id: string | null
          selected_model_id: string | null
          selected_runtime_id: string | null
          selected_target_id: string | null
          status: string
          strategy_version: string
          task_id: string
          trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          capability_requirements?: NonNullable<Json>
          context_requirements?: NonNullable<Json>
          created_at?: string
          dispatchable?: boolean
          evaluation?: NonNullable<Json>
          fallback_target_ids?: string[]
          id?: string
          live_model_id?: string | null
          live_provider_id?: string | null
          mode?: string
          organization_id: string
          policy_constraints?: NonNullable<Json>
          routing_decision_id?: string | null
          routing_reason?: string | null
          selected_compute_node_id?: string | null
          selected_model_id?: string | null
          selected_runtime_id?: string | null
          selected_target_id?: string | null
          status: string
          strategy_version: string
          task_id: string
          trace_id?: string | null
        }
        Update: {
          capability_requirements?: NonNullable<Json>
          context_requirements?: NonNullable<Json>
          created_at?: string
          dispatchable?: boolean
          evaluation?: NonNullable<Json>
          fallback_target_ids?: string[]
          id?: string
          live_model_id?: string | null
          live_provider_id?: string | null
          mode?: string
          organization_id?: string
          policy_constraints?: NonNullable<Json>
          routing_decision_id?: string | null
          routing_reason?: string | null
          selected_compute_node_id?: string | null
          selected_model_id?: string | null
          selected_runtime_id?: string | null
          selected_target_id?: string | null
          status?: string
          strategy_version?: string
          task_id?: string
          trace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "execution_strategies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_strategies_routing_decision_id_fkey"
            columns: ["routing_decision_id"]
            isOneToOne: false
            referencedRelation: "routing_decisions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_strategies_selected_target_id_fkey"
            columns: ["selected_target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_strategies_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      execution_targets: {
        Row: {
          compute_node_id: string | null
          context_window_advertised: number | null
          context_window_effective: number | null
          context_window_verified: number | null
          created_at: string
          created_by: string | null
          estimated_latency_ms: number | null
          id: string
          maximum_safe_context_window: number | null
          metadata: NonNullable<Json>
          model_id: string
          name: string
          organization_id: string
          privacy_classes_supported: string[]
          provider_id: string | null
          readiness_checked_at: string | null
          readiness_reasons: NonNullable<Json>
          readiness_status: string
          residency_regions: string[]
          runtime_id: string | null
          slug: string
          sovereignty_class: string | null
          status: string
          target_kind: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          compute_node_id?: string | null
          context_window_advertised?: number | null
          context_window_effective?: number | null
          context_window_verified?: number | null
          created_at?: string
          created_by?: string | null
          estimated_latency_ms?: number | null
          id?: string
          maximum_safe_context_window?: number | null
          metadata?: NonNullable<Json>
          model_id: string
          name: string
          organization_id: string
          privacy_classes_supported?: string[]
          provider_id?: string | null
          readiness_checked_at?: string | null
          readiness_reasons?: NonNullable<Json>
          readiness_status?: string
          residency_regions?: string[]
          runtime_id?: string | null
          slug: string
          sovereignty_class?: string | null
          status?: string
          target_kind: string
          updated_at?: string
        }
        Update: {
          compute_node_id?: string | null
          context_window_advertised?: number | null
          context_window_effective?: number | null
          context_window_verified?: number | null
          created_at?: string
          created_by?: string | null
          estimated_latency_ms?: number | null
          id?: string
          maximum_safe_context_window?: number | null
          metadata?: NonNullable<Json>
          model_id?: string
          name?: string
          organization_id?: string
          privacy_classes_supported?: string[]
          provider_id?: string | null
          readiness_checked_at?: string | null
          readiness_reasons?: NonNullable<Json>
          readiness_status?: string
          residency_regions?: string[]
          runtime_id?: string | null
          slug?: string
          sovereignty_class?: string | null
          status?: string
          target_kind?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "execution_targets_compute_node_id_fkey"
            columns: ["compute_node_id"]
            isOneToOne: false
            referencedRelation: "compute_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_targets_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_targets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_targets_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_targets_runtime_id_fkey"
            columns: ["runtime_id"]
            isOneToOne: false
            referencedRelation: "runtimes"
            referencedColumns: ["id"]
          },
        ]
      }
      execution_transports: {
        Row: {
          adapter: string
          approved_at: string
          approved_by: string
          endpoint: string
          endpoint_secret: string
          input_rate_usd: number | null
          organization_id: string
          output_rate_usd: number | null
          pricing_source: string | null
          revoked_at: string | null
          target_id: string
          target_snapshot: string
          validated_at: string | null
          validation_error: string | null
          verified_capabilities: string[]
        }
        ComputedFields: never
        Insert: {
          adapter?: string
          approved_at?: string
          approved_by: string
          endpoint: string
          endpoint_secret: string
          input_rate_usd?: number | null
          organization_id: string
          output_rate_usd?: number | null
          pricing_source?: string | null
          revoked_at?: string | null
          target_id: string
          target_snapshot: string
          validated_at?: string | null
          validation_error?: string | null
          verified_capabilities?: string[]
        }
        Update: {
          adapter?: string
          approved_at?: string
          approved_by?: string
          endpoint?: string
          endpoint_secret?: string
          input_rate_usd?: number | null
          organization_id?: string
          output_rate_usd?: number | null
          pricing_source?: string | null
          revoked_at?: string | null
          target_id?: string
          target_snapshot?: string
          validated_at?: string | null
          validation_error?: string | null
          verified_capabilities?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "execution_transports_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "execution_transports_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: true
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
        ]
      }
      fabric_rollouts: {
        Row: {
          agent_id: string | null
          allowed_target_ids: string[]
          application_id: string
          created_at: string
          created_by: string | null
          id: string
          max_avg_cost_usd: number | null
          max_failure_rate: number
          max_fallback_rate: number
          max_p95_latency_ms: number
          max_requests: number
          max_spend_usd: number
          min_samples: number
          name: string
          observation_started_at: string | null
          organization_id: string
          requests_used: number
          spend_used_usd: number
          state: string
          state_changed_at: string
          state_changed_by: string | null
          state_evidence: NonNullable<Json>
          state_reason: string | null
          traffic_percent: number
          updated_at: string
          version: number
          window_hours: number
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          allowed_target_ids?: string[]
          application_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_avg_cost_usd?: number | null
          max_failure_rate?: number
          max_fallback_rate?: number
          max_p95_latency_ms?: number
          max_requests?: number
          max_spend_usd?: number
          min_samples?: number
          name?: string
          observation_started_at?: string | null
          organization_id: string
          requests_used?: number
          spend_used_usd?: number
          state?: string
          state_changed_at?: string
          state_changed_by?: string | null
          state_evidence?: NonNullable<Json>
          state_reason?: string | null
          traffic_percent?: number
          updated_at?: string
          version?: number
          window_hours?: number
        }
        Update: {
          agent_id?: string | null
          allowed_target_ids?: string[]
          application_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          max_avg_cost_usd?: number | null
          max_failure_rate?: number
          max_fallback_rate?: number
          max_p95_latency_ms?: number
          max_requests?: number
          max_spend_usd?: number
          min_samples?: number
          name?: string
          observation_started_at?: string | null
          organization_id?: string
          requests_used?: number
          spend_used_usd?: number
          state?: string
          state_changed_at?: string
          state_changed_by?: string | null
          state_evidence?: NonNullable<Json>
          state_reason?: string | null
          traffic_percent?: number
          updated_at?: string
          version?: number
          window_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "fabric_rollouts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabric_rollouts_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fabric_rollouts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      first_party_products: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          name: string
          organization_id: string
          product_key: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name: string
          organization_id: string
          product_key: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          name?: string
          organization_id?: string
          product_key?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "first_party_products_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      gateways: {
        Row: {
          budget_cap: number
          created_at: string
          fallback: boolean
          id: string
          max_cost_per_request: number
          name: string
          organisation_id: string
          pii_redaction: boolean
          provider_id: string | null
          strategy: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          budget_cap?: number
          created_at?: string
          fallback?: boolean
          id?: string
          max_cost_per_request?: number
          name: string
          organisation_id: string
          pii_redaction?: boolean
          provider_id?: string | null
          strategy?: string
          user_id?: string
        }
        Update: {
          budget_cap?: number
          created_at?: string
          fallback?: boolean
          id?: string
          max_cost_per_request?: number
          name?: string
          organisation_id?: string
          pii_redaction?: boolean
          provider_id?: string | null
          strategy?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gateways_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gateways_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      governance_alerts: {
        Row: {
          action: string
          audit_event_id: string
          created_at: string
          failed_task_ids: string[]
          from_version: number | null
          id: string
          organization_id: string
          pending_request_ids: string[]
          rule_id: string | null
          rule_kind: string
          to_version: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          audit_event_id: string
          created_at?: string
          failed_task_ids?: string[]
          from_version?: number | null
          id?: string
          organization_id: string
          pending_request_ids?: string[]
          rule_id?: string | null
          rule_kind: string
          to_version?: number | null
        }
        Update: {
          action?: string
          audit_event_id?: string
          created_at?: string
          failed_task_ids?: string[]
          from_version?: number | null
          id?: string
          organization_id?: string
          pending_request_ids?: string[]
          rule_id?: string | null
          rule_kind?: string
          to_version?: number | null
        }
        Relationships: []
      }
      idempotency_keys: {
        Row: {
          application_id: string | null
          created_at: string
          idempotency_key: string
          organization_id: string
          request_hash: string
          task_id: string
          tenant_binding_id: string | null
        }
        ComputedFields: never
        Insert: {
          application_id?: string | null
          created_at?: string
          idempotency_key: string
          organization_id: string
          request_hash: string
          task_id: string
          tenant_binding_id?: string | null
        }
        Update: {
          application_id?: string | null
          created_at?: string
          idempotency_key?: string
          organization_id?: string
          request_hash?: string
          task_id?: string
          tenant_binding_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "idempotency_keys_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "idempotency_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "idempotency_keys_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "idempotency_keys_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: false
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
        ]
      }
      improvement_candidates: {
        Row: {
          agent_id: string
          base_version_id: string
          created_at: string
          created_by: string
          criteria_version: number | null
          diagnosis_rule: string | null
          eli_metadata: Json | null
          eli_source_candidate_id: string | null
          id: string
          organization_id: string
          origin: string
          proposal: NonNullable<Json>
          rationale: string
          saved_version_id: string | null
          screening: NonNullable<Json>
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          base_version_id: string
          created_at?: string
          created_by: string
          criteria_version?: number | null
          diagnosis_rule?: string | null
          eli_metadata?: Json | null
          eli_source_candidate_id?: string | null
          id?: string
          organization_id: string
          origin: string
          proposal: NonNullable<Json>
          rationale?: string
          saved_version_id?: string | null
          screening?: NonNullable<Json>
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          agent_id?: string
          base_version_id?: string
          created_at?: string
          created_by?: string
          criteria_version?: number | null
          diagnosis_rule?: string | null
          eli_metadata?: Json | null
          eli_source_candidate_id?: string | null
          id?: string
          organization_id?: string
          origin?: string
          proposal?: NonNullable<Json>
          rationale?: string
          saved_version_id?: string | null
          screening?: NonNullable<Json>
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "improvement_candidates_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_candidates_base_version_id_fkey"
            columns: ["base_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_candidates_eli_source_candidate_id_fkey"
            columns: ["eli_source_candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_candidates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "improvement_candidates_saved_version_id_fkey"
            columns: ["saved_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      models: {
        Row: {
          availability: string
          availability_checked_at: string | null
          capabilities: string[]
          context_window: number
          created_at: string
          id: string
          input_cost_per_unit: number
          metadata: NonNullable<Json>
          model_identifier: string
          name: string
          organization_id: string
          output_cost_per_unit: number
          provider_id: string
          status: Database["public"]["Enums"]["model_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          availability?: string
          availability_checked_at?: string | null
          capabilities?: string[]
          context_window?: number
          created_at?: string
          id?: string
          input_cost_per_unit?: number
          metadata?: NonNullable<Json>
          model_identifier: string
          name: string
          organization_id: string
          output_cost_per_unit?: number
          provider_id: string
          status?: Database["public"]["Enums"]["model_status"]
          updated_at?: string
        }
        Update: {
          availability?: string
          availability_checked_at?: string | null
          capabilities?: string[]
          context_window?: number
          created_at?: string
          id?: string
          input_cost_per_unit?: number
          metadata?: NonNullable<Json>
          model_identifier?: string
          name?: string
          organization_id?: string
          output_cost_per_unit?: number
          provider_id?: string
          status?: Database["public"]["Enums"]["model_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "models_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "models_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      node_capabilities: {
        Row: {
          capability: string
          id: string
          node_id: string
          observed_at: string
          source: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          capability: string
          id?: string
          node_id: string
          observed_at?: string
          source?: string
          value?: NonNullable<Json>
        }
        Update: {
          capability?: string
          id?: string
          node_id?: string
          observed_at?: string
          source?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "node_capabilities_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "compute_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      node_credentials: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          last_status: string | null
          last_verified_at: string | null
          node_id: string
          organization_id: string
          revoked_at: string | null
          scope: string
          token_hash: string
          token_prefix: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          last_status?: string | null
          last_verified_at?: string | null
          node_id: string
          organization_id: string
          revoked_at?: string | null
          scope?: string
          token_hash: string
          token_prefix: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          last_status?: string | null
          last_verified_at?: string | null
          node_id?: string
          organization_id?: string
          revoked_at?: string | null
          scope?: string
          token_hash?: string
          token_prefix?: string
        }
        Relationships: [
          {
            foreignKeyName: "node_credentials_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "compute_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "node_credentials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      node_health: {
        Row: {
          available_memory_gb: number | null
          gpu_utilisation: number | null
          id: string
          latency_ms: number | null
          load: number | null
          metadata: NonNullable<Json>
          node_id: string
          observed_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          available_memory_gb?: number | null
          gpu_utilisation?: number | null
          id?: string
          latency_ms?: number | null
          load?: number | null
          metadata?: NonNullable<Json>
          node_id: string
          observed_at?: string
          status: string
        }
        Update: {
          available_memory_gb?: number | null
          gpu_utilisation?: number | null
          id?: string
          latency_ms?: number | null
          load?: number | null
          metadata?: NonNullable<Json>
          node_id?: string
          observed_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "node_health_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "compute_nodes"
            referencedColumns: ["id"]
          },
        ]
      }
      node_runtimes: {
        Row: {
          created_at: string
          health: NonNullable<Json>
          metadata: NonNullable<Json>
          node_id: string
          runtime_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          health?: NonNullable<Json>
          metadata?: NonNullable<Json>
          node_id: string
          runtime_id: string
          status?: string
        }
        Update: {
          created_at?: string
          health?: NonNullable<Json>
          metadata?: NonNullable<Json>
          node_id?: string
          runtime_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "node_runtimes_node_id_fkey"
            columns: ["node_id"]
            isOneToOne: false
            referencedRelation: "compute_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "node_runtimes_runtime_id_fkey"
            columns: ["runtime_id"]
            isOneToOne: false
            referencedRelation: "runtimes"
            referencedColumns: ["id"]
          },
        ]
      }
      organisations: {
        Row: {
          billing_mode: Database["public"]["Enums"]["billing_mode"]
          created_at: string
          environment: string
          id: string
          name: string
          organization_type: Database["public"]["Enums"]["org_type"]
          plan: string
          platform_fee_rate: number
          region: string
          slug: string | null
          status: Database["public"]["Enums"]["org_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_mode?: Database["public"]["Enums"]["billing_mode"]
          created_at?: string
          environment?: string
          id?: string
          name: string
          organization_type?: Database["public"]["Enums"]["org_type"]
          plan?: string
          platform_fee_rate?: number
          region?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
          user_id?: string
        }
        Update: {
          billing_mode?: Database["public"]["Enums"]["billing_mode"]
          created_at?: string
          environment?: string
          id?: string
          name?: string
          organization_type?: Database["public"]["Enums"]["org_type"]
          plan?: string
          platform_fee_rate?: number
          region?: string
          slug?: string | null
          status?: Database["public"]["Enums"]["org_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["member_role"]
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      outcome_evaluations: {
        Row: {
          conclusion: string | null
          created_at: string
          created_by: string | null
          definition_key: string
          definition_version: number
          dimensions: NonNullable<Json>
          execution_id: string | null
          id: string
          idempotency_key: string
          method: string
          organization_id: string
          provenance: NonNullable<Json>
          status: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          conclusion?: string | null
          created_at?: string
          created_by?: string | null
          definition_key: string
          definition_version: number
          dimensions?: NonNullable<Json>
          execution_id?: string | null
          id?: string
          idempotency_key: string
          method: string
          organization_id: string
          provenance?: NonNullable<Json>
          status: string
          task_id: string
        }
        Update: {
          conclusion?: string | null
          created_at?: string
          created_by?: string | null
          definition_key?: string
          definition_version?: number
          dimensions?: NonNullable<Json>
          execution_id?: string | null
          id?: string
          idempotency_key?: string
          method?: string
          organization_id?: string
          provenance?: NonNullable<Json>
          status?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "outcome_evaluations_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "ai_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcome_evaluations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "outcome_evaluations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_agents: {
        Row: {
          agent_id: string
          created_at: string
          created_by: string
          id: string
          organization_id: string
          playbook_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          created_at?: string
          created_by?: string
          id?: string
          organization_id: string
          playbook_id: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          playbook_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbook_agents_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_agents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_agents_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_runs: {
        Row: {
          agent_id: string | null
          completed_at: string | null
          cost: number
          created_at: string
          created_by: string | null
          evaluation_summary: Json | null
          id: string
          input_snapshot: NonNullable<Json>
          latency_ms: number
          organization_id: string
          output_snapshot: Json | null
          playbook_id: string
          playbook_version_id: string
          started_at: string
          status: string
          step_results: NonNullable<Json>
          tokens_input: number
          tokens_output: number
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          completed_at?: string | null
          cost?: number
          created_at?: string
          created_by?: string | null
          evaluation_summary?: Json | null
          id?: string
          input_snapshot?: NonNullable<Json>
          latency_ms?: number
          organization_id: string
          output_snapshot?: Json | null
          playbook_id: string
          playbook_version_id: string
          started_at?: string
          status?: string
          step_results?: NonNullable<Json>
          tokens_input?: number
          tokens_output?: number
        }
        Update: {
          agent_id?: string | null
          completed_at?: string | null
          cost?: number
          created_at?: string
          created_by?: string | null
          evaluation_summary?: Json | null
          id?: string
          input_snapshot?: NonNullable<Json>
          latency_ms?: number
          organization_id?: string
          output_snapshot?: Json | null
          playbook_id?: string
          playbook_version_id?: string
          started_at?: string
          status?: string
          step_results?: NonNullable<Json>
          tokens_input?: number
          tokens_output?: number
        }
        Relationships: [
          {
            foreignKeyName: "playbook_runs_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_runs_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "playbooks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_runs_playbook_version_id_fkey"
            columns: ["playbook_version_id"]
            isOneToOne: false
            referencedRelation: "playbook_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      playbook_versions: {
        Row: {
          change_note: string
          configuration: NonNullable<Json>
          created_at: string
          created_by: string
          id: string
          organization_id: string
          parent_version_id: string | null
          playbook_id: string
          published_at: string | null
          published_by: string | null
          purpose: string
          status: string
          updated_at: string
          version_number: number
        }
        ComputedFields: never
        Insert: {
          change_note?: string
          configuration?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          organization_id: string
          parent_version_id?: string | null
          playbook_id: string
          published_at?: string | null
          published_by?: string | null
          purpose?: string
          status?: string
          updated_at?: string
          version_number: number
        }
        Update: {
          change_note?: string
          configuration?: NonNullable<Json>
          created_at?: string
          created_by?: string
          id?: string
          organization_id?: string
          parent_version_id?: string | null
          playbook_id?: string
          published_at?: string | null
          published_by?: string | null
          purpose?: string
          status?: string
          updated_at?: string
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "playbook_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_versions_parent_version_id_fkey"
            columns: ["parent_version_id"]
            isOneToOne: false
            referencedRelation: "playbook_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbook_versions_playbook_id_fkey"
            columns: ["playbook_id"]
            isOneToOne: false
            referencedRelation: "playbooks"
            referencedColumns: ["id"]
          },
        ]
      }
      playbooks: {
        Row: {
          archived_at: string | null
          category: string
          created_at: string
          created_by: string
          current_version_id: string | null
          description: string
          edit_min_role: Database["public"]["Enums"]["member_role"]
          id: string
          name: string
          organization_id: string
          publish_min_role: Database["public"]["Enums"]["member_role"]
          purpose: string
          run_min_role: Database["public"]["Enums"]["member_role"]
          slug: string
          source_objective_id: string | null
          status: string
          template_key: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          category?: string
          created_at?: string
          created_by?: string
          current_version_id?: string | null
          description?: string
          edit_min_role?: Database["public"]["Enums"]["member_role"]
          id?: string
          name: string
          organization_id: string
          publish_min_role?: Database["public"]["Enums"]["member_role"]
          purpose?: string
          run_min_role?: Database["public"]["Enums"]["member_role"]
          slug: string
          source_objective_id?: string | null
          status?: string
          template_key?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          category?: string
          created_at?: string
          created_by?: string
          current_version_id?: string | null
          description?: string
          edit_min_role?: Database["public"]["Enums"]["member_role"]
          id?: string
          name?: string
          organization_id?: string
          publish_min_role?: Database["public"]["Enums"]["member_role"]
          purpose?: string
          run_min_role?: Database["public"]["Enums"]["member_role"]
          slug?: string
          source_objective_id?: string | null
          status?: string
          template_key?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "playbooks_current_version_fk"
            columns: ["current_version_id"]
            isOneToOne: false
            referencedRelation: "playbook_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbooks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playbooks_source_objective_id_fkey"
            columns: ["source_objective_id"]
            isOneToOne: false
            referencedRelation: "work_objectives"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          email: string | null
          id: string
          onboarding_completed: boolean
          onboarding_complexity: string | null
          onboarding_intent: string | null
          onboarding_priorities: string[]
          onboarding_step: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id: string
          onboarding_completed?: boolean
          onboarding_complexity?: string | null
          onboarding_intent?: string | null
          onboarding_priorities?: string[]
          onboarding_step?: number
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          email?: string | null
          id?: string
          onboarding_completed?: boolean
          onboarding_complexity?: string | null
          onboarding_intent?: string | null
          onboarding_priorities?: string[]
          onboarding_step?: number
          updated_at?: string
        }
        Relationships: []
      }
      provider_credentials: {
        Row: {
          last4: string
          provider_id: string
          secret: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          last4: string
          provider_id: string
          secret: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          last4?: string
          provider_id?: string
          secret?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "provider_credentials_provider_id_fkey"
            columns: ["provider_id"]
            isOneToOne: true
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
        ]
      }
      providers: {
        Row: {
          connection_mode: Database["public"]["Enums"]["connection_mode"]
          created_at: string
          health_checked_at: string | null
          health_error: string | null
          health_latency_ms: number | null
          health_status: string
          id: string
          key_ref: string
          name: string | null
          organisation_id: string
          provider: string
          provider_type: Database["public"]["Enums"]["provider_type"]
          slug: string | null
          status: Database["public"]["Enums"]["provider_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          connection_mode?: Database["public"]["Enums"]["connection_mode"]
          created_at?: string
          health_checked_at?: string | null
          health_error?: string | null
          health_latency_ms?: number | null
          health_status?: string
          id?: string
          key_ref?: string
          name?: string | null
          organisation_id: string
          provider: string
          provider_type?: Database["public"]["Enums"]["provider_type"]
          slug?: string | null
          status?: Database["public"]["Enums"]["provider_status"]
          updated_at?: string
          user_id?: string
        }
        Update: {
          connection_mode?: Database["public"]["Enums"]["connection_mode"]
          created_at?: string
          health_checked_at?: string | null
          health_error?: string | null
          health_latency_ms?: number | null
          health_status?: string
          id?: string
          key_ref?: string
          name?: string | null
          organisation_id?: string
          provider?: string
          provider_type?: Database["public"]["Enums"]["provider_type"]
          slug?: string | null
          status?: Database["public"]["Enums"]["provider_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "providers_organisation_id_fkey"
            columns: ["organisation_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      replay_experiments: {
        Row: {
          agent_id: string
          base_version_id: string
          candidate_id: string
          completed_at: string | null
          cost_cap_usd: number
          created_at: string
          created_by: string
          cursor: number
          id: string
          organization_id: string
          reserved_usd: number
          sample_scope: string
          source_task_ids: string[]
          spent_usd: number
          status: string
          unknown_exposure_usd: number
        }
        ComputedFields: never
        Insert: {
          agent_id: string
          base_version_id: string
          candidate_id: string
          completed_at?: string | null
          cost_cap_usd?: number
          created_at?: string
          created_by: string
          cursor?: number
          id?: string
          organization_id: string
          reserved_usd?: number
          sample_scope?: string
          source_task_ids: string[]
          spent_usd?: number
          status?: string
          unknown_exposure_usd?: number
        }
        Update: {
          agent_id?: string
          base_version_id?: string
          candidate_id?: string
          completed_at?: string | null
          cost_cap_usd?: number
          created_at?: string
          created_by?: string
          cursor?: number
          id?: string
          organization_id?: string
          reserved_usd?: number
          sample_scope?: string
          source_task_ids?: string[]
          spent_usd?: number
          status?: string
          unknown_exposure_usd?: number
        }
        Relationships: [
          {
            foreignKeyName: "replay_experiments_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_experiments_base_version_id_fkey"
            columns: ["base_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_experiments_candidate_id_fkey"
            columns: ["candidate_id"]
            isOneToOne: false
            referencedRelation: "improvement_candidates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_experiments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      replay_outcome_evaluations: {
        Row: {
          conclusion: string | null
          created_at: string
          created_by: string | null
          criteria_version: number | null
          definition_key: string
          definition_version: number
          experiment_id: string
          id: string
          method: string
          organization_id: string
          replay_run_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          conclusion?: string | null
          created_at?: string
          created_by?: string | null
          criteria_version?: number | null
          definition_key: string
          definition_version?: number
          experiment_id: string
          id?: string
          method: string
          organization_id: string
          replay_run_id: string
          status: string
        }
        Update: {
          conclusion?: string | null
          created_at?: string
          created_by?: string | null
          criteria_version?: number | null
          definition_key?: string
          definition_version?: number
          experiment_id?: string
          id?: string
          method?: string
          organization_id?: string
          replay_run_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "replay_outcome_evaluations_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "replay_experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_outcome_evaluations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_outcome_evaluations_replay_run_id_fkey"
            columns: ["replay_run_id"]
            isOneToOne: false
            referencedRelation: "replay_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      replay_runs: {
        Row: {
          arm: string
          cost_usd: number
          created_at: string
          error_code: string | null
          experiment_id: string
          id: string
          input_tokens: number
          latency_ms: number | null
          model_identifier: string
          organization_id: string
          output: string | null
          output_tokens: number
          reasoning_effort: string
          source_task_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          arm: string
          cost_usd?: number
          created_at?: string
          error_code?: string | null
          experiment_id: string
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_identifier: string
          organization_id: string
          output?: string | null
          output_tokens?: number
          reasoning_effort: string
          source_task_id: string
          status: string
        }
        Update: {
          arm?: string
          cost_usd?: number
          created_at?: string
          error_code?: string | null
          experiment_id?: string
          id?: string
          input_tokens?: number
          latency_ms?: number | null
          model_identifier?: string
          organization_id?: string
          output?: string | null
          output_tokens?: number
          reasoning_effort?: string
          source_task_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "replay_runs_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "replay_experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_runs_source_task_id_fkey"
            columns: ["source_task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      replay_send_claims: {
        Row: {
          arm: string
          created_at: string
          experiment_id: string
          id: string
          organization_id: string
          reserved_usd: number
          settled_at: string | null
          settled_cost_usd: number | null
          source_task_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          arm: string
          created_at?: string
          experiment_id: string
          id?: string
          organization_id: string
          reserved_usd: number
          settled_at?: string | null
          settled_cost_usd?: number | null
          source_task_id: string
          status?: string
        }
        Update: {
          arm?: string
          created_at?: string
          experiment_id?: string
          id?: string
          organization_id?: string
          reserved_usd?: number
          settled_at?: string | null
          settled_cost_usd?: number | null
          source_task_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "replay_send_claims_experiment_id_fkey"
            columns: ["experiment_id"]
            isOneToOne: false
            referencedRelation: "replay_experiments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "replay_send_claims_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      response_cache: {
        Row: {
          cache_key: string
          cost_amount: number
          created_at: string
          expires_at: string
          hit_count: number
          input_tokens: number
          latency_ms: number | null
          model_id: string | null
          organization_id: string
          output: NonNullable<Json>
          output_tokens: number
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          cache_key: string
          cost_amount?: number
          created_at?: string
          expires_at: string
          hit_count?: number
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          organization_id: string
          output: NonNullable<Json>
          output_tokens?: number
          task_id?: string | null
        }
        Update: {
          cache_key?: string
          cost_amount?: number
          created_at?: string
          expires_at?: string
          hit_count?: number
          input_tokens?: number
          latency_ms?: number | null
          model_id?: string | null
          organization_id?: string
          output?: NonNullable<Json>
          output_tokens?: number
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "response_cache_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "response_cache_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "response_cache_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      routing_decisions: {
        Row: {
          candidates: NonNullable<Json>
          created_at: string
          cutover_arm: string | null
          dispatch_evidence: Json | null
          dispatched_target_id: string | null
          execution_policy_id: string | null
          execution_strategy_id: string | null
          execution_target_id: string | null
          id: string
          organization_id: string
          reason: string
          rollout_id: string | null
          rollout_version: number | null
          rule: string
          selected_model_id: string | null
          selected_provider_id: string | null
          task_id: string
        }
        ComputedFields: never
        Insert: {
          candidates?: NonNullable<Json>
          created_at?: string
          cutover_arm?: string | null
          dispatch_evidence?: Json | null
          dispatched_target_id?: string | null
          execution_policy_id?: string | null
          execution_strategy_id?: string | null
          execution_target_id?: string | null
          id?: string
          organization_id: string
          reason: string
          rollout_id?: string | null
          rollout_version?: number | null
          rule: string
          selected_model_id?: string | null
          selected_provider_id?: string | null
          task_id: string
        }
        Update: {
          candidates?: NonNullable<Json>
          created_at?: string
          cutover_arm?: string | null
          dispatch_evidence?: Json | null
          dispatched_target_id?: string | null
          execution_policy_id?: string | null
          execution_strategy_id?: string | null
          execution_target_id?: string | null
          id?: string
          organization_id?: string
          reason?: string
          rollout_id?: string | null
          rollout_version?: number | null
          rule?: string
          selected_model_id?: string | null
          selected_provider_id?: string | null
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "routing_decisions_dispatched_target_id_fkey"
            columns: ["dispatched_target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_execution_policy_id_fkey"
            columns: ["execution_policy_id"]
            isOneToOne: false
            referencedRelation: "execution_policies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_execution_strategy_id_fkey"
            columns: ["execution_strategy_id"]
            isOneToOne: false
            referencedRelation: "execution_strategies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_execution_target_id_fkey"
            columns: ["execution_target_id"]
            isOneToOne: false
            referencedRelation: "execution_targets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_rollout_id_fkey"
            columns: ["rollout_id"]
            isOneToOne: false
            referencedRelation: "fabric_rollouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_selected_model_id_fkey"
            columns: ["selected_model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_selected_provider_id_fkey"
            columns: ["selected_provider_id"]
            isOneToOne: false
            referencedRelation: "providers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "routing_decisions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      run_feedback: {
        Row: {
          agent_id: string | null
          agent_version_id: string | null
          api_key_id: string | null
          comment: string | null
          correction: string | null
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          rating: number
          source: string
          task_id: string
        }
        ComputedFields: never
        Insert: {
          agent_id?: string | null
          agent_version_id?: string | null
          api_key_id?: string | null
          comment?: string | null
          correction?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          rating: number
          source?: string
          task_id: string
        }
        Update: {
          agent_id?: string | null
          agent_version_id?: string | null
          api_key_id?: string | null
          comment?: string | null
          correction?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          rating?: number
          source?: string
          task_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "run_feedback_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_feedback_agent_version_id_fkey"
            columns: ["agent_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_feedback_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_feedback_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "run_feedback_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      runtime_alerts: {
        Row: {
          details: NonNullable<Json>
          first_seen: string
          id: string
          last_seen: string
          message: string
          organization_id: string
          resolved_at: string | null
          rule: string
          severity: string
          status: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          details?: NonNullable<Json>
          first_seen?: string
          id?: string
          last_seen?: string
          message: string
          organization_id: string
          resolved_at?: string | null
          rule: string
          severity?: string
          status?: string
          updated_by?: string | null
        }
        Update: {
          details?: NonNullable<Json>
          first_seen?: string
          id?: string
          last_seen?: string
          message?: string
          organization_id?: string
          resolved_at?: string | null
          rule?: string
          severity?: string
          status?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runtime_alerts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      runtime_models: {
        Row: {
          capabilities: NonNullable<Json>
          context_window: number | null
          created_at: string
          metadata: NonNullable<Json>
          model_id: string
          runtime_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          capabilities?: NonNullable<Json>
          context_window?: number | null
          created_at?: string
          metadata?: NonNullable<Json>
          model_id: string
          runtime_id: string
          status?: string
        }
        Update: {
          capabilities?: NonNullable<Json>
          context_window?: number | null
          created_at?: string
          metadata?: NonNullable<Json>
          model_id?: string
          runtime_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "runtime_models_model_id_fkey"
            columns: ["model_id"]
            isOneToOne: false
            referencedRelation: "models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "runtime_models_runtime_id_fkey"
            columns: ["runtime_id"]
            isOneToOne: false
            referencedRelation: "runtimes"
            referencedColumns: ["id"]
          },
        ]
      }
      runtimes: {
        Row: {
          capabilities: NonNullable<Json>
          configuration: NonNullable<Json>
          created_at: string
          endpoint: string | null
          id: string
          name: string
          organization_id: string
          protocol: string | null
          runtime_type: string
          slug: string
          status: string
          updated_at: string
          version: string | null
        }
        ComputedFields: never
        Insert: {
          capabilities?: NonNullable<Json>
          configuration?: NonNullable<Json>
          created_at?: string
          endpoint?: string | null
          id?: string
          name: string
          organization_id: string
          protocol?: string | null
          runtime_type: string
          slug: string
          status?: string
          updated_at?: string
          version?: string | null
        }
        Update: {
          capabilities?: NonNullable<Json>
          configuration?: NonNullable<Json>
          created_at?: string
          endpoint?: string | null
          id?: string
          name?: string
          organization_id?: string
          protocol?: string | null
          runtime_type?: string
          slug?: string
          status?: string
          updated_at?: string
          version?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "runtimes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      setup_wizard_progress: {
        Row: {
          config: NonNullable<Json>
          launched: boolean
          step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config?: NonNullable<Json>
          launched?: boolean
          step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          launched?: boolean
          step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      shadow_runs: {
        Row: {
          created_at: string
          error: string | null
          id: string
          live_cost: number
          live_latency_ms: number | null
          live_output: string | null
          organization_id: string
          shadow_cost: number
          shadow_failed: boolean
          shadow_latency_ms: number | null
          shadow_output: string | null
          shadow_test_id: string
          task_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          live_cost?: number
          live_latency_ms?: number | null
          live_output?: string | null
          organization_id: string
          shadow_cost?: number
          shadow_failed?: boolean
          shadow_latency_ms?: number | null
          shadow_output?: string | null
          shadow_test_id: string
          task_id?: string | null
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          live_cost?: number
          live_latency_ms?: number | null
          live_output?: string | null
          organization_id?: string
          shadow_cost?: number
          shadow_failed?: boolean
          shadow_latency_ms?: number | null
          shadow_output?: string | null
          shadow_test_id?: string
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shadow_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shadow_runs_shadow_test_id_fkey"
            columns: ["shadow_test_id"]
            isOneToOne: false
            referencedRelation: "shadow_tests"
            referencedColumns: ["id"]
          },
        ]
      }
      shadow_tests: {
        Row: {
          accept_permit_id: string | null
          agent_id: string
          baseline_version_id: string | null
          created_at: string
          finished_at: string | null
          id: string
          max_runs: number
          organization_id: string
          runs_done: number
          sample_pct: number
          started_by: string | null
          status: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          accept_permit_id?: string | null
          agent_id: string
          baseline_version_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          max_runs?: number
          organization_id: string
          runs_done?: number
          sample_pct?: number
          started_by?: string | null
          status?: string
          version_id: string
        }
        Update: {
          accept_permit_id?: string | null
          agent_id?: string
          baseline_version_id?: string | null
          created_at?: string
          finished_at?: string | null
          id?: string
          max_runs?: number
          organization_id?: string
          runs_done?: number
          sample_pct?: number
          started_by?: string | null
          status?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shadow_tests_accept_permit_id_fkey"
            columns: ["accept_permit_id"]
            isOneToOne: false
            referencedRelation: "accept_permits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shadow_tests_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shadow_tests_baseline_version_id_fkey"
            columns: ["baseline_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shadow_tests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shadow_tests_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_budget_reservations: {
        Row: {
          actual_tokens: number | null
          actual_usd: number | null
          application_id: string
          created_at: string
          limit_usd: number | null
          organization_id: string
          period_start: string
          reserved_tokens: number
          reserved_usd: number
          settled_at: string | null
          status: string
          task_id: string
          tenant_binding_id: string
          token_limit: number | null
        }
        ComputedFields: never
        Insert: {
          actual_tokens?: number | null
          actual_usd?: number | null
          application_id: string
          created_at?: string
          limit_usd?: number | null
          organization_id: string
          period_start: string
          reserved_tokens: number
          reserved_usd: number
          settled_at?: string | null
          status?: string
          task_id: string
          tenant_binding_id: string
          token_limit?: number | null
        }
        Update: {
          actual_tokens?: number | null
          actual_usd?: number | null
          application_id?: string
          created_at?: string
          limit_usd?: number | null
          organization_id?: string
          period_start?: string
          reserved_tokens?: number
          reserved_usd?: number
          settled_at?: string | null
          status?: string
          task_id?: string
          tenant_binding_id?: string
          token_limit?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "tenant_budget_reservations_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_budget_reservations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_budget_reservations_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: true
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_budget_reservations_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: false
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_budgets: {
        Row: {
          application_id: string
          created_at: string
          created_by: string | null
          id: string
          monthly_limit_usd: number | null
          monthly_token_limit: number | null
          organization_id: string
          tenant_binding_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          application_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          monthly_limit_usd?: number | null
          monthly_token_limit?: number | null
          organization_id: string
          tenant_binding_id: string
          updated_at?: string
        }
        Update: {
          application_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          monthly_limit_usd?: number | null
          monthly_token_limit?: number | null
          organization_id?: string
          tenant_binding_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_budgets_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_budgets_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tenant_budgets_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: true
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
        ]
      }
      tenant_invitations: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          accepted_org: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          new_org_name: string | null
          note: string | null
          organization_id: string | null
          role: Database["public"]["Enums"]["member_role"]
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          accepted_org?: string | null
          created_at?: string
          email: string
          expires_at?: string
          id?: string
          invited_by?: string
          new_org_name?: string | null
          note?: string | null
          organization_id?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          accepted_org?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          new_org_name?: string | null
          note?: string | null
          organization_id?: string | null
          role?: Database["public"]["Enums"]["member_role"]
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "tenant_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      tool_executions: {
        Row: {
          action_hash: string | null
          actor_ref: string | null
          agent_id: string | null
          api_key_id: string | null
          application_id: string | null
          approval_channel: string | null
          approval_issuer_id: string | null
          approval_jti: string | null
          approver_ref: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: string
          id: string
          input: NonNullable<Json>
          latency_ms: number | null
          organization_id: string
          output: Json | null
          reason: string
          risk_class: string
          task_id: string | null
          tenant_binding_id: string | null
          tenant_ref: string | null
          tool_id: string
          trace_id: string
        }
        ComputedFields: never
        Insert: {
          action_hash?: string | null
          actor_ref?: string | null
          agent_id?: string | null
          api_key_id?: string | null
          application_id?: string | null
          approval_channel?: string | null
          approval_issuer_id?: string | null
          approval_jti?: string | null
          approver_ref?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision: string
          id?: string
          input?: NonNullable<Json>
          latency_ms?: number | null
          organization_id: string
          output?: Json | null
          reason: string
          risk_class: string
          task_id?: string | null
          tenant_binding_id?: string | null
          tenant_ref?: string | null
          tool_id: string
          trace_id: string
        }
        Update: {
          action_hash?: string | null
          actor_ref?: string | null
          agent_id?: string | null
          api_key_id?: string | null
          application_id?: string | null
          approval_channel?: string | null
          approval_issuer_id?: string | null
          approval_jti?: string | null
          approver_ref?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: string
          id?: string
          input?: NonNullable<Json>
          latency_ms?: number | null
          organization_id?: string
          output?: Json | null
          reason?: string
          risk_class?: string
          task_id?: string | null
          tenant_binding_id?: string | null
          tenant_ref?: string | null
          tool_id?: string
          trace_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tool_executions_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_api_key_id_fkey"
            columns: ["api_key_id"]
            isOneToOne: false
            referencedRelation: "api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_application_id_fkey"
            columns: ["application_id"]
            isOneToOne: false
            referencedRelation: "applications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_approval_issuer_id_fkey"
            columns: ["approval_issuer_id"]
            isOneToOne: false
            referencedRelation: "delegation_issuers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_tenant_binding_id_fkey"
            columns: ["tenant_binding_id"]
            isOneToOne: false
            referencedRelation: "application_tenant_bindings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tool_executions_tool_id_fkey"
            columns: ["tool_id"]
            isOneToOne: false
            referencedRelation: "tools"
            referencedColumns: ["id"]
          },
        ]
      }
      tools: {
        Row: {
          created_at: string
          created_by: string
          description: string | null
          id: string
          input_schema: NonNullable<Json>
          name: string
          organization_id: string
          risk_class: string
          slug: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          input_schema?: NonNullable<Json>
          name: string
          organization_id: string
          risk_class?: string
          slug: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          description?: string | null
          id?: string
          input_schema?: NonNullable<Json>
          name?: string
          organization_id?: string
          risk_class?: string
          slug?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tools_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
      troubleshoot_logs: {
        Row: {
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          issue_state: string
          prompt: string
          resolved_at: string | null
          resolved_by: string | null
          response_excerpt: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          issue_state?: string
          prompt: string
          resolved_at?: string | null
          resolved_by?: string | null
          response_excerpt?: string | null
          status: string
          user_id: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          issue_state?: string
          prompt?: string
          resolved_at?: string | null
          resolved_by?: string | null
          response_excerpt?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      version_rollouts: {
        Row: {
          accept_permit_id: string | null
          agent_id: string
          baseline_version_id: string | null
          created_at: string
          finished_at: string | null
          history: NonNullable<Json>
          id: string
          last_check: NonNullable<Json>
          organization_id: string
          reason: string | null
          stage_index: number
          stage_started_at: string
          stages: number[]
          started_by: string | null
          status: string
          updated_at: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          accept_permit_id?: string | null
          agent_id: string
          baseline_version_id?: string | null
          created_at?: string
          finished_at?: string | null
          history?: NonNullable<Json>
          id?: string
          last_check?: NonNullable<Json>
          organization_id: string
          reason?: string | null
          stage_index?: number
          stage_started_at?: string
          stages?: number[]
          started_by?: string | null
          status?: string
          updated_at?: string
          version_id: string
        }
        Update: {
          accept_permit_id?: string | null
          agent_id?: string
          baseline_version_id?: string | null
          created_at?: string
          finished_at?: string | null
          history?: NonNullable<Json>
          id?: string
          last_check?: NonNullable<Json>
          organization_id?: string
          reason?: string | null
          stage_index?: number
          stage_started_at?: string
          stages?: number[]
          started_by?: string | null
          status?: string
          updated_at?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "version_rollouts_accept_permit_id_fkey"
            columns: ["accept_permit_id"]
            isOneToOne: false
            referencedRelation: "accept_permits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_rollouts_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_rollouts_baseline_version_id_fkey"
            columns: ["baseline_version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_rollouts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_rollouts_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "agent_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      work_objectives: {
        Row: {
          advanced: NonNullable<Json>
          created_at: string
          created_by: string
          estimate: NonNullable<Json>
          id: string
          inputs: NonNullable<Json>
          last_result: Json | null
          last_task_id: string | null
          objective: string
          organization_id: string
          output_pref: string
          plan: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advanced?: NonNullable<Json>
          created_at?: string
          created_by?: string
          estimate?: NonNullable<Json>
          id?: string
          inputs?: NonNullable<Json>
          last_result?: Json | null
          last_task_id?: string | null
          objective: string
          organization_id: string
          output_pref?: string
          plan?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          advanced?: NonNullable<Json>
          created_at?: string
          created_by?: string
          estimate?: NonNullable<Json>
          id?: string
          inputs?: NonNullable<Json>
          last_result?: Json | null
          last_task_id?: string | null
          objective?: string
          organization_id?: string
          output_pref?: string
          plan?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_objectives_last_task_id_fkey"
            columns: ["last_task_id"]
            isOneToOne: false
            referencedRelation: "ai_tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_objectives_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organisations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _alert: {
        Args: {
          _active: boolean
          _details: Json
          _msg: string
          _org: string
          _rule: string
          _sev: string
        }
        Returns: undefined
      }
      accept_consume_permit: {
        Args: { _stage: string; _version: string }
        Returns: boolean
      }
      accept_invitation: { Args: { _id: string }; Returns: string }
      accept_permit_payload: {
        Args: {
          p: Omit<
            Database["public"]["Tables"]["accept_permits"]["Row"],
            Database["public"]["Tables"]["accept_permits"]["ComputedFields"]
          >
        }
        Returns: string
      }
      accept_sign: { Args: { _payload: string }; Returns: string }
      accept_take_permit: {
        Args: { _pct: number; _stage: string; _version: string }
        Returns: string
      }
      accrue_invoice: {
        Args: { _byok: boolean; _cost_usd: number; _org: string }
        Returns: undefined
      }
      activate_agent_version: { Args: { _version: string }; Returns: undefined }
      add_org_member: {
        Args: {
          _email: string
          _org: string
          _role: Database["public"]["Enums"]["member_role"]
        }
        Returns: string
      }
      admin_billing_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_create_invitation: {
        Args: {
          _email: string
          _new_org_name: string
          _note: string
          _org: string
          _role: Database["public"]["Enums"]["member_role"]
        }
        Returns: string
      }
      admin_economics: { Args: { _days: number }; Returns: Json }
      admin_exists: { Args: Record<PropertyKey, never>; Returns: boolean }
      admin_issue_annual_invoice: { Args: { _org: string }; Returns: string }
      admin_list_organisations: {
        Args: Record<PropertyKey, never>
        Returns: {
          agent_count: number
          application_count: number
          billing_mode: Database["public"]["Enums"]["billing_mode"]
          created_at: string
          id: string
          member_count: number
          name: string
          organization_type: Database["public"]["Enums"]["org_type"]
          plan: string
          slug: string
          status: Database["public"]["Enums"]["org_status"]
        }[]
      }
      admin_list_sessions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          id: string
          ip: string
          updated_at: string
          user_agent: string
          user_id: string
        }[]
      }
      admin_list_signups: {
        Args: Record<PropertyKey, never>
        Returns: {
          confirmed: boolean
          created_at: string
          email: string
          id: string
          last_sign_in_at: string
          provider: string
        }[]
      }
      admin_partner_progress: {
        Args: Record<PropertyKey, never>
        Returns: {
          accept_approved: number
          agent_versions: number
          assure_approved: number
          completed_runs: number
          cost_usd: number
          email: string
          expires_at: string
          invitation_id: string
          organization_id: string
          organization_name: string
          runs: number
          status: string
        }[]
      }
      admin_platform_counts: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_revoke_invitation: { Args: { _id: string }; Returns: undefined }
      admin_set_invoice_status: {
        Args: {
          _id: string
          _reference: string
          _status: Database["public"]["Enums"]["invoice_status"]
        }
        Returns: undefined
      }
      admin_set_issue_state: {
        Args: { _id: string; _state: string }
        Returns: undefined
      }
      admin_upsert_enterprise_agreement: {
        Args: {
          _annual: number
          _availability: number
          _end: string
          _error_rate: number
          _fee: number
          _notes: string
          _org: string
          _p95: number
          _rate_limit: number
          _region: string
          _start: string
          _terms: number
        }
        Returns: undefined
      }
      assure_test_is_protected: { Args: { _test: string }; Returns: boolean }
      assure_version_approved: { Args: { _version: string }; Returns: boolean }
      cancel_rollout: { Args: { _id: string }; Returns: undefined }
      choose_plan: { Args: { _org: string; _plan: string }; Returns: undefined }
      claim_delegated_request: {
        Args: {
          _actor_ref: string
          _app: string
          _binding: string
          _expires_at: string
          _idempotency_key: string
          _issuer_id: string
          _jti: string
          _org: string
          _request_hash: string
          _task_id: string
        }
        Returns: {
          outcome: string
          prior_task_id: string
        }[]
      }
      claim_first_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      claim_shadow_slot: { Args: { _id: string }; Returns: boolean }
      close_due_invoices: { Args: { _org?: string }; Returns: number }
      consume_rate_limit: {
        Args: { _key: string }
        Returns: {
          allowed: boolean
          limit_per_minute: number
          remaining: number
          reset_at: string
        }[]
      }
      context_purge_expired_metadata: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_agent_version: {
        Args: {
          _activate: boolean
          _agent: string
          _cache: boolean
          _effort: string
          _model: string
          _notes: string
          _system_prompt: string
          _tools: string[]
        }
        Returns: string
      }
      create_api_key: {
        Args: {
          _application?: string
          _env: Database["public"]["Enums"]["app_environment"]
          _expires_at?: string
          _name: string
          _org: string
        }
        Returns: {
          api_key: string
          id: string
          key_prefix: string
        }[]
      }
      decide_tool_execution: {
        Args: { _approve: boolean; _id: string; _note?: string }
        Returns: undefined
      }
      decide_tool_execution_delegated: {
        Args: {
          _action_hash: string
          _app: string
          _approve: boolean
          _approver_ref: string
          _binding: string
          _expires_at: string
          _id: string
          _issuer_id: string
          _jti: string
          _note?: string
          _org: string
        }
        Returns: string
      }
      ensure_managed_runtime: {
        Args: { _org: string }
        Returns: {
          model_id: string
          provider_id: string
        }[]
      }
      evaluate_budget_alerts: { Args: { _org: string }; Returns: undefined }
      evaluate_rollout: { Args: { _agent: string }; Returns: string }
      evaluate_runtime_alerts: { Args: { _org: string }; Returns: undefined }
      fabric_cutover_breaches: {
        Args: {
          _m: Json
          _r: Omit<
            Database["public"]["Tables"]["fabric_rollouts"]["Row"],
            Database["public"]["Tables"]["fabric_rollouts"]["ComputedFields"]
          >
        }
        Returns: string[]
      }
      fabric_cutover_metrics: { Args: { _id: string }; Returns: Json }
      fabric_cutover_reserve: {
        Args: {
          _estimate: number
          _id: string
          _target: string
          _task: string
          _version: number
        }
        Returns: boolean
      }
      fabric_cutover_transition: {
        Args: {
          _actor: string
          _expected_version: number
          _id: string
          _reason: string
          _to: string
          _traffic?: number
        }
        Returns: number
      }
      fabric_node_heartbeat:
        | {
            Args: { _hash: string; _node: string; _status: string }
            Returns: Json
          }
        | {
            Args: {
              _available_memory_gb?: number
              _gpu_utilisation?: number
              _hash: string
              _latency_ms?: number
              _load?: number
              _metadata?: Json
              _node: string
              _status: string
            }
            Returns: Json
          }
      fabric_record_validation: {
        Args: {
          _approved_at: string
          _error: string
          _ok: boolean
          _snapshot: string
          _target: string
        }
        Returns: boolean
      }
      fabric_rollout_admit: {
        Args: { _id: string; _version: number }
        Returns: boolean
      }
      fabric_rollout_configure: {
        Args: { _config: Json; _expected_version: number; _id: string }
        Returns: number
      }
      fabric_rollout_evaluate: { Args: { _id: string }; Returns: Json }
      fabric_rollout_settle: {
        Args: { _cost: number; _id: string }
        Returns: undefined
      }
      fabric_rollout_transition: {
        Args: {
          _actor: string
          _evidence: Json
          _expected_version: number
          _id: string
          _reason: string
          _to: string
        }
        Returns: number
      }
      fabric_valid_permit: {
        Args: { _agent: string; _org: string; _version: string }
        Returns: string
      }
      get_provider_secret: { Args: { _provider: string }; Returns: string }
      greatest_role: {
        Args: { _r: Database["public"]["Enums"]["member_role"] }
        Returns: Database["public"]["Enums"]["member_role"]
      }
      has_org_role: {
        Args: { _min: Database["public"]["Enums"]["member_role"]; _org: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_org_member: { Args: { _org: string }; Returns: boolean }
      model_org: { Args: { _m: string }; Returns: string }
      node_org: { Args: { _node: string }; Returns: string }
      org_members_with_profiles: {
        Args: { _org: string }
        Returns: {
          created_at: string
          display_name: string
          email: string
          id: string
          role: Database["public"]["Enums"]["member_role"]
          status: string
          user_id: string
        }[]
      }
      org_role: {
        Args: { _org: string }
        Returns: Database["public"]["Enums"]["member_role"]
      }
      publish_playbook_version: {
        Args: { _note?: string; _version: string }
        Returns: undefined
      }
      record_usage: {
        Args: {
          _idem: string
          _meter: string
          _org: string
          _provider_cost_usd?: number
          _qty: number
        }
        Returns: undefined
      }
      remove_org_member: { Args: { _member: string }; Returns: undefined }
      replay_claim_send: {
        Args: {
          _arm: string
          _estimate: number
          _experiment: string
          _task: string
        }
        Returns: boolean
      }
      replay_settle_send: {
        Args: {
          _arm: string
          _cost: number
          _experiment: string
          _task: string
        }
        Returns: undefined
      }
      rerun_deployment: { Args: { _id: string }; Returns: undefined }
      reserve_fabric_spend: {
        Args: { _amount: number; _task: string }
        Returns: boolean
      }
      reserve_tenant_budget: {
        Args: {
          _app: string
          _binding: string
          _org: string
          _task: string
          _tokens: number
          _usd: number
        }
        Returns: {
          committed_tokens: number
          committed_usd: number
          held_tokens: number
          held_usd: number
          limit_usd: number
          outcome: string
          token_limit: number
        }[]
      }
      revoke_api_key: { Args: { _id: string }; Returns: undefined }
      role_rank: {
        Args: { _r: Database["public"]["Enums"]["member_role"] }
        Returns: number
      }
      rollback_playbook: { Args: { _version: string }; Returns: undefined }
      runtime_org: { Args: { _rt: string }; Returns: string }
      seed_sample_data: { Args: { _org: string }; Returns: Json }
      set_alert_status: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      set_assure_policy_status: {
        Args: { _id: string; _status: string }
        Returns: undefined
      }
      set_member_role: {
        Args: {
          _member: string
          _role: Database["public"]["Enums"]["member_role"]
        }
        Returns: undefined
      }
      set_provider_credential: {
        Args: { _provider: string; _secret: string }
        Returns: string
      }
      shares_org_with: { Args: { _user: string }; Returns: boolean }
      start_rollout: {
        Args: { _stages: number[]; _version: string }
        Returns: string
      }
      start_shadow_test: {
        Args: { _max_runs: number; _sample_pct: number; _version: string }
        Returns: string
      }
      stop_shadow_test: { Args: { _id: string }; Returns: undefined }
      submit_run_accept_review: { Args: { _task_id: string }; Returns: Json }
      tenant_usage_summary: {
        Args: { _app?: string; _from?: string; _org: string }
        Returns: {
          application_id: string
          application_name: string
          binding_status: string
          budget_id: string
          completed: number
          cost_usd: number
          display_name: string
          failed: number
          held_tokens: number
          held_usd: number
          input_tokens: number
          month_tokens: number
          month_usd: number
          monthly_limit_usd: number
          monthly_token_limit: number
          open_holds: number
          output_tokens: number
          runs: number
          tenant_binding_id: string
          tenant_ref: string
          total_tokens: number
        }[]
      }
      verify_api_key: {
        Args: { _raw: string }
        Returns: {
          application_id: string
          environment: Database["public"]["Enums"]["app_environment"]
          key_id: string
          organization_id: string
        }[]
      }
      write_audit: {
        Args: {
          _action: string
          _eid: string
          _etype: string
          _meta?: Json
          _new: Json
          _org: string
          _prev: Json
        }
        Returns: undefined
      }
    }
    Enums: {
      agent_status: "DRAFT" | "ACTIVE" | "PAUSED" | "ARCHIVED"
      api_key_status: "ACTIVE" | "REVOKED" | "EXPIRED"
      app_environment: "DEVELOPMENT" | "STAGING" | "PRODUCTION"
      app_role: "admin" | "moderator" | "user"
      app_status: "ACTIVE" | "PAUSED" | "ARCHIVED"
      autonomy_level: "B0" | "L1" | "L2" | "L3" | "L4" | "L5"
      billing_mode:
        | "INTERNAL"
        | "FREE"
        | "SUBSCRIPTION"
        | "USAGE"
        | "HYBRID"
        | "ENTERPRISE"
        | "SUSPENDED"
      connection_mode: "BYOK" | "GATEWAY_MANAGED"
      credit_entry_type:
        | "GRANT"
        | "PURCHASE"
        | "USAGE"
        | "ADJUSTMENT"
        | "EXPIRY"
      execution_status:
        | "STARTED"
        | "COMPLETED"
        | "FAILED"
        | "CANCELLED"
        | "TIMEOUT"
      invoice_status: "DRAFT" | "OPEN" | "PAID" | "VOID" | "UNCOLLECTIBLE"
      member_role:
        | "PLATFORM_OWNER"
        | "ORG_OWNER"
        | "ADMIN"
        | "DEVELOPER"
        | "OPERATOR"
        | "VIEWER"
      model_status: "ACTIVE" | "DEPRECATED" | "DISABLED"
      org_status: "ACTIVE" | "SUSPENDED" | "ARCHIVED"
      org_type: "INTERNAL" | "CUSTOMER"
      provider_status: "NOT_CONFIGURED" | "CONFIGURED" | "DISABLED"
      provider_type:
        | "OPENAI"
        | "ANTHROPIC"
        | "GOOGLE"
        | "QWEN"
        | "MISTRAL"
        | "CUSTOM"
      subscription_status:
        | "TRIALING"
        | "ACTIVE"
        | "PAST_DUE"
        | "CANCELED"
        | "INCOMPLETE"
      task_status:
        | "QUEUED"
        | "ROUTING"
        | "CONTEXT_BUILDING"
        | "EXECUTING"
        | "COMPLETED"
        | "FAILED"
        | "CANCELLED"
        | "TIMEOUT"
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
      agent_status: ["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"],
      api_key_status: ["ACTIVE", "REVOKED", "EXPIRED"],
      app_environment: ["DEVELOPMENT", "STAGING", "PRODUCTION"],
      app_role: ["admin", "moderator", "user"],
      app_status: ["ACTIVE", "PAUSED", "ARCHIVED"],
      autonomy_level: ["B0", "L1", "L2", "L3", "L4", "L5"],
      billing_mode: [
        "INTERNAL",
        "FREE",
        "SUBSCRIPTION",
        "USAGE",
        "HYBRID",
        "ENTERPRISE",
        "SUSPENDED",
      ],
      connection_mode: ["BYOK", "GATEWAY_MANAGED"],
      credit_entry_type: ["GRANT", "PURCHASE", "USAGE", "ADJUSTMENT", "EXPIRY"],
      execution_status: [
        "STARTED",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
        "TIMEOUT",
      ],
      invoice_status: ["DRAFT", "OPEN", "PAID", "VOID", "UNCOLLECTIBLE"],
      member_role: [
        "PLATFORM_OWNER",
        "ORG_OWNER",
        "ADMIN",
        "DEVELOPER",
        "OPERATOR",
        "VIEWER",
      ],
      model_status: ["ACTIVE", "DEPRECATED", "DISABLED"],
      org_status: ["ACTIVE", "SUSPENDED", "ARCHIVED"],
      org_type: ["INTERNAL", "CUSTOMER"],
      provider_status: ["NOT_CONFIGURED", "CONFIGURED", "DISABLED"],
      provider_type: [
        "OPENAI",
        "ANTHROPIC",
        "GOOGLE",
        "QWEN",
        "MISTRAL",
        "CUSTOM",
      ],
      subscription_status: [
        "TRIALING",
        "ACTIVE",
        "PAST_DUE",
        "CANCELED",
        "INCOMPLETE",
      ],
      task_status: [
        "QUEUED",
        "ROUTING",
        "CONTEXT_BUILDING",
        "EXECUTING",
        "COMPLETED",
        "FAILED",
        "CANCELLED",
        "TIMEOUT",
      ],
    },
  },
} as const
