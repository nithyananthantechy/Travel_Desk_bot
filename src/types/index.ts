import type { UserRole, TravelType, RequestStatus } from '../config';

export interface User {
  id: string;
  slack_user_id: string;
  slack_team_id: string;
  email: string | null;
  display_name: string | null;
  role: UserRole;
  manager_slack_id: string | null;
  emergency_contact: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface UserPreference {
  id: string;
  user_id: string;
  travel_type: TravelType;
  preference_key: string;
  preference_value: string;
  created_at: Date;
}

export interface TravelRequest {
  id: string;
  request_number: string;
  requester_id: string;
  travel_type: TravelType;
  priority: 'normal' | 'vip';
  pnr_encrypted: string | null;
  request_payload: RequestPayload;
  estimated_cost_cents: number | null;
  status: RequestStatus;
  manager_slack_id: string | null;
  approved_at: Date | null;
  rejection_reason: string | null;
  travel_desk_slack_id: string | null;
  assigned_at: Date | null;
  booked_at: Date | null;
  ticket_uploaded_at: Date | null;
  slack_channel_id: string | null;
  slack_thread_ts: string | null;
  sla_due_at: Date | null;
  escalated_at: Date | null;
  freshservice_ticket_id: string | null;
  created_at: Date;
  updated_at: Date;
}


export interface RequestPayload {
  origin?: string;
  destination?: string;
  travel_date?: string;
  return_date?: string;
  passengers?: number;
  class?: string; // economy, business, etc.
  preference_notes?: string;
  hotel_check_in?: string;
  hotel_check_out?: string;
  hotel_guests?: number;
  cab_pickup_address?: string;
  cab_drop_address?: string;
  train_number?: string;
  bus_operator?: string;
  estimated_cost?: string;
  [key: string]: unknown;
}

export interface TicketUpload {
  id: string;
  travel_request_id: string;
  file_name: string;
  file_path: string;
  file_size_bytes: number | null;
  uploaded_by_slack_id: string;
  uploaded_at: Date;
}

export interface Reminder {
  id: string;
  travel_request_id: string;
  reminder_type: string;
  slack_user_id: string;
  slack_channel_id: string | null;
  scheduled_at: Date;
  sent_at: Date | null;
  payload: Record<string, unknown> | null;
  created_at: Date;
}

export interface AuditLogEntry {
  id: string;
  actor_slack_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown> | null;
  created_at: Date;
}
