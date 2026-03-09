-- Smart Travel Desk & Personal Travel Assistant
-- PostgreSQL schema for enterprise travel management

-- ============================================
-- ENUMS
-- ============================================
CREATE TYPE user_role AS ENUM ('employee', 'manager', 'travel_desk', 'vip_ceo', 'admin');
CREATE TYPE travel_type AS ENUM ('flight', 'train', 'bus', 'cab', 'hotel');
CREATE TYPE request_status AS ENUM (
  'draft', 'submitted', 'manager_approved', 'manager_rejected',
  'travel_desk_assigned', 'booked', 'ticket_uploaded', 'completed', 'cancelled'
);
CREATE TYPE sla_priority AS ENUM ('normal', 'vip');

-- ============================================
-- USERS & ROLES
-- ============================================
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slack_user_id VARCHAR(32) NOT NULL UNIQUE,
  slack_team_id VARCHAR(32) NOT NULL,
  email VARCHAR(255),
  display_name VARCHAR(255),
  role user_role NOT NULL DEFAULT 'employee',
  manager_slack_id VARCHAR(32),
  emergency_contact TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_slack_user ON users(slack_user_id);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_manager ON users(manager_slack_id);

-- ============================================
-- USER PREFERENCES (seat/room memory)
-- ============================================
CREATE TABLE user_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  travel_type travel_type NOT NULL,
  preference_key VARCHAR(64) NOT NULL,
  preference_value TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, travel_type, preference_key)
);

CREATE INDEX idx_user_preferences_user ON user_preferences(user_id);

-- ============================================
-- TRAVEL REQUESTS
-- ============================================
CREATE TABLE travel_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_number VARCHAR(24) NOT NULL UNIQUE,
  requester_id UUID NOT NULL REFERENCES users(id),
  travel_type travel_type NOT NULL,
  priority sla_priority NOT NULL DEFAULT 'normal',
  -- Encrypted PNR / booking ref (decrypt in app)
  pnr_encrypted TEXT,
  -- Request payload (JSON): origin, destination, dates, class, etc.
  request_payload JSONB NOT NULL,
  estimated_cost_cents INTEGER,
  status request_status NOT NULL DEFAULT 'draft',
  manager_slack_id VARCHAR(32),
  approved_at TIMESTAMPTZ,
  rejection_reason TEXT,
  travel_desk_slack_id VARCHAR(32),
  assigned_at TIMESTAMPTZ,
  booked_at TIMESTAMPTZ,
  ticket_uploaded_at TIMESTAMPTZ,
  slack_channel_id VARCHAR(32),
  slack_thread_ts VARCHAR(32),
  sla_due_at TIMESTAMPTZ,
  escalated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_travel_requests_requester ON travel_requests(requester_id);
CREATE INDEX idx_travel_requests_status ON travel_requests(status);
CREATE INDEX idx_travel_requests_sla ON travel_requests(sla_due_at) WHERE sla_due_at IS NOT NULL;
CREATE INDEX idx_travel_requests_request_number ON travel_requests(request_number);

-- ============================================
-- TICKETS / UPLOADS
-- ============================================
CREATE TABLE ticket_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_request_id UUID NOT NULL REFERENCES travel_requests(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  file_size_bytes INTEGER,
  uploaded_by_slack_id VARCHAR(32) NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ticket_uploads_request ON ticket_uploads(travel_request_id);

-- ============================================
-- REMINDERS (scheduled)
-- ============================================
CREATE TABLE reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  travel_request_id UUID NOT NULL REFERENCES travel_requests(id) ON DELETE CASCADE,
  reminder_type VARCHAR(64) NOT NULL,
  slack_user_id VARCHAR(32) NOT NULL,
  slack_channel_id VARCHAR(32),
  scheduled_at TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_reminders_scheduled ON reminders(scheduled_at) WHERE sent_at IS NULL;

-- ============================================
-- AUDIT LOG
-- ============================================
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_slack_id VARCHAR(32),
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID,
  details JSONB,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_audit_log_actor ON audit_log(actor_slack_id);
CREATE INDEX idx_audit_log_created ON audit_log(created_at);

-- ============================================
-- POLICY RULES (configurable)
-- ============================================
CREATE TABLE policy_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_key VARCHAR(64) NOT NULL UNIQUE,
  rule_value JSONB NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed default policy (can override via env). rule_value is JSONB (number).
INSERT INTO policy_rules (rule_key, rule_value, description) VALUES
  ('economy_limit_cents', to_jsonb(1500000), 'Max economy flight in paise/INR*100'),
  ('business_limit_cents', to_jsonb(5000000), 'Max business flight in paise/INR*100'),
  ('hotel_daily_limit_cents', to_jsonb(80000), 'Max hotel per day in paise'),
  ('hotel_vip_daily_limit_cents', to_jsonb(200000), 'Max hotel per day VIP in paise'),
  ('sla_normal_minutes', to_jsonb(30), 'SLA normal in minutes'),
  ('sla_vip_minutes', to_jsonb(15), 'SLA VIP in minutes');

-- ============================================
-- TRIGGERS
-- ============================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER travel_requests_updated_at BEFORE UPDATE ON travel_requests
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
CREATE TRIGGER policy_rules_updated_at BEFORE UPDATE ON policy_rules
  FOR EACH ROW EXECUTE PROCEDURE set_updated_at();
