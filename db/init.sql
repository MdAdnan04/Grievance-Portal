-- Custom types
CREATE TYPE "UserRole" AS ENUM ('CITIZEN', 'FIELD_CREW', 'DEPT_SUPERVISOR', 'DEPT_HEAD', 'CITY_AUDITOR', 'ADMIN');
CREATE TYPE "TicketStatus" AS ENUM (
  'SUBMITTED',
  'ROUTED',
  'TRIAGEQUEUE',
  'ASSIGNED',
  'INPROGRESS',
  'PENDINGFIELDPROOF',
  'PENDINGCITIZENVERIFICATION',
  'DISPUTED',
  'CLOSED',
  'CANCELLED'
);
CREATE TYPE "TicketPriority" AS ENUM ('LOW', 'STANDARD', 'HIGH', 'CRITICAL');
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO', 'AUDIO');
CREATE TYPE "VerificationResult" AS ENUM ('PASS', 'FAIL', 'INCONCLUSIVE');
CREATE TYPE "SlaTier" AS ENUM ('L1', 'L2', 'L3');
CREATE TYPE "NotificationChannel" AS ENUM ('SMS', 'WHATSAPP', 'EMAIL', 'PUSH', 'IN_APP');
-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username VARCHAR(255) UNIQUE,
  phone VARCHAR(20) UNIQUE NOT NULL,
  email VARCHAR(255) UNIQUE,
  name VARCHAR(255) NOT NULL,
  date_of_birth DATE,
  location TEXT,
  state VARCHAR(255),
  district VARCHAR(255),
  city VARCHAR(255),
  pin_code VARCHAR(20),
  role "UserRole" NOT NULL DEFAULT 'CITIZEN',
  avatar_url TEXT,
  is_active BOOLEAN DEFAULT true,
  email_verified_at TIMESTAMPTZ,
  phone_verified_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  department_id UUID,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_users_phone ON users(phone);
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_active ON users(is_active) WHERE is_active = true;
-- Departments table
CREATE TABLE departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  contact_email VARCHAR(255),
  contact_phone VARCHAR(20),
  ward_polygon BYTEA,
  zone_polygon BYTEA,
  asset_polygons JSONB DEFAULT '[]'::jsonb,
  sla_config JSONB NOT NULL DEFAULT '{}',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_departments_slug ON departments(slug);
-- Categories table
CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id),
  slug VARCHAR(50) NOT NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  icon VARCHAR(100),
  sla_hours JSONB NOT NULL DEFAULT '{"Critical": 12, "High": 48, "Standard": 120, "Low": 720}',
  requires_field_proof BOOLEAN DEFAULT true,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(department_id, slug)
);
CREATE INDEX idx_categories_department ON categories(department_id);
CREATE INDEX idx_categories_slug ON categories(slug);
-- Tickets table (core)
CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number VARCHAR(20) UNIQUE NOT NULL,
  canonical_ticket_id UUID REFERENCES tickets(id),
  report_count INTEGER DEFAULT 1,
  title VARCHAR(500) NOT NULL,
  description TEXT,
  location BYTEA NOT NULL,
  location_accuracy_meters INTEGER,
  location_verified BOOLEAN DEFAULT false,
  address TEXT,
  ward_id UUID,
  zone_id UUID,
  department_id UUID REFERENCES departments(id),
  category_id UUID REFERENCES categories(id),
  severity VARCHAR(50),
  priority "TicketPriority" DEFAULT 'STANDARD',
  status "TicketStatus" DEFAULT 'SUBMITTED',
  ai_classification JSONB,
  ai_confidence DECIMAL(3,2),
  
  assigned_crew_id UUID REFERENCES users(id),
  assigned_supervisor_id UUID REFERENCES users(id),
  sla_due_at TIMESTAMPTZ,
  sla_paused_at TIMESTAMPTZ,
  sla_breach_level "SlaTier",
  matched_keyword VARCHAR(255),
  is_repeated BOOLEAN DEFAULT false,
  closure_code VARCHAR(10),
  pending_verification_at TIMESTAMPTZ,
  admin_override_code VARCHAR(10),
  closed_by_override BOOLEAN DEFAULT false,
  closed_at TIMESTAMPTZ,
  closed_by UUID REFERENCES users(id),
  cancellation_reason TEXT,
  created_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);
CREATE INDEX idx_tickets_canonical ON tickets(canonical_ticket_id);
CREATE INDEX idx_tickets_status ON tickets(status);
CREATE INDEX idx_tickets_priority ON tickets(priority);
CREATE INDEX idx_tickets_department ON tickets(department_id);
CREATE INDEX idx_tickets_category ON tickets(category_id);

CREATE INDEX idx_tickets_assigned_crew ON tickets(assigned_crew_id);
CREATE INDEX idx_tickets_sla_due ON tickets(sla_due_at) WHERE sla_due_at IS NOT NULL;

CREATE INDEX idx_tickets_created_by ON tickets(created_by);
CREATE INDEX idx_tickets_created_at ON tickets(created_at DESC);
-- Ticket reporters (co-reporters from auto-merge)
CREATE TABLE ticket_reporters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_original_reporter BOOLEAN DEFAULT false,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  notification_preferences JSONB DEFAULT '{"sms": true, "whatsapp": true, "email": true, "push": true}'::jsonb,
  verified_at TIMESTAMPTZ,
  verification_vote VARCHAR(20),
  UNIQUE(ticket_id, user_id)
);
CREATE INDEX idx_ticket_reporters_ticket ON ticket_reporters(ticket_id);
CREATE INDEX idx_ticket_reporters_user ON ticket_reporters(user_id);
-- Media attachments
CREATE TABLE media (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL REFERENCES users(id),
  type "MediaType" NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size BIGINT NOT NULL,
  s3_key VARCHAR(500) NOT NULL,
  s3_bucket VARCHAR(100) NOT NULL,
  thumbnail_s3_key VARCHAR(500),
  width INTEGER,
  height INTEGER,
  duration_seconds INTEGER,
  exif_data JSONB,
  gps_latitude DECIMAL(10, 8),
  gps_longitude DECIMAL(11, 8),
  gps_accuracy_meters INTEGER,
  captured_at TIMESTAMPTZ,
  is_live_capture BOOLEAN DEFAULT false,
  is_field_proof BOOLEAN DEFAULT false,
  verification_result "VerificationResult",
  verification_details JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_media_ticket ON media(ticket_id);
CREATE INDEX idx_media_uploaded_by ON media(uploaded_by);
CREATE INDEX idx_media_field_proof ON media(is_field_proof) WHERE is_field_proof = true;
-- SLA configuration per category x priority
CREATE TABLE sla_policies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id),
  priority "TicketPriority" NOT NULL,
  response_hours INTEGER NOT NULL,
  resolution_hours INTEGER NOT NULL,
  l1_escalation_hours INTEGER,
  l2_escalation_hours INTEGER,
  l3_escalation_hours INTEGER,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(category_id, priority)
);
-- SLA breach events
CREATE TABLE sla_breaches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  tier "SlaTier" NOT NULL,
  breached_at TIMESTAMPTZ DEFAULT NOW(),
  notified_users UUID[],
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_sla_breaches_ticket ON sla_breaches(ticket_id);
CREATE INDEX idx_sla_breaches_tier ON sla_breaches(tier);
CREATE INDEX idx_sla_breaches_breached_at ON sla_breaches(breached_at DESC);
-- Field proof submissions
CREATE TABLE field_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  crew_id UUID NOT NULL REFERENCES users(id),
  media_id UUID NOT NULL REFERENCES media(id),
  gps_location BYTEA NOT NULL,
  distance_from_ticket_meters DECIMAL(8,2),
  within_geofence BOOLEAN GENERATED ALWAYS AS (distance_from_ticket_meters <= 50) STORED,
  captured_at TIMESTAMPTZ NOT NULL,
  device_info JSONB,
  offline_queue_id VARCHAR(100),
  synced_at TIMESTAMPTZ,
  verification_result "VerificationResult",
  verification_details JSONB,
  verified_at TIMESTAMPTZ,
  verified_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_field_proofs_ticket ON field_proofs(ticket_id);
CREATE INDEX idx_field_proofs_crew ON field_proofs(crew_id);
CREATE INDEX idx_field_proofs_synced ON field_proofs(synced_at) WHERE synced_at IS NOT NULL;
-- Citizen verifications
CREATE TABLE citizen_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES users(id),
  vote VARCHAR(20) NOT NULL CHECK (vote IN ('approve', 'dispute')),
  reason TEXT,
  dispute_media_id UUID REFERENCES media(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_citizen_verifications_ticket ON citizen_verifications(ticket_id);
CREATE INDEX idx_citizen_verifications_reporter ON citizen_verifications(reporter_id);
-- Repeat failure detection
CREATE TABLE repeat_failures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  original_ticket_id UUID NOT NULL REFERENCES tickets(id),
  new_ticket_id UUID NOT NULL REFERENCES tickets(id),
  distance_meters DECIMAL(8,2),
  days_between INTEGER,
  semantic_similarity DECIMAL(3,2),
  vlm_similarity DECIMAL(3,2),
  is_confirmed BOOLEAN DEFAULT false,
  responsible_crew_id UUID REFERENCES users(id),
  responsible_department_id UUID REFERENCES departments(id),
  penalty_points INTEGER DEFAULT 0,
  escalated_to_auditor BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ
);
CREATE INDEX idx_repeat_failures_original ON repeat_failures(original_ticket_id);
CREATE INDEX idx_repeat_failures_new ON repeat_failures(new_ticket_id);
CREATE INDEX idx_repeat_failures_crew ON repeat_failures(responsible_crew_id);
-- Department accountability scores
CREATE TABLE department_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES departments(id),
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_tickets INTEGER DEFAULT 0,
  sla_compliance_rate DECIMAL(5,2) DEFAULT 100,
  avg_response_time_hours DECIMAL(8,2),
  avg_resolution_time_hours DECIMAL(8,2),
  repeat_failure_count INTEGER DEFAULT 0,
  repeat_failure_penalty INTEGER DEFAULT 0,
  citizen_satisfaction_score DECIMAL(3,2),
  overall_score DECIMAL(5,2) GENERATED ALWAYS AS (
    sla_compliance_rate * 0.4 +
    (100 - LEAST(avg_response_time_hours * 2, 100)) * 0.2 +
    (100 - LEAST(avg_resolution_time_hours * 0.5, 100)) * 0.2 +
    (100 - LEAST(repeat_failure_penalty * 10, 100)) * 0.1 +
    COALESCE(citizen_satisfaction_score * 10, 50) * 0.1
  ) STORED,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(department_id, period_start, period_end)
);
CREATE INDEX idx_dept_scores_department ON department_scores(department_id);
CREATE INDEX idx_dept_scores_period ON department_scores(period_start, period_end);
-- Notifications
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ticket_id UUID REFERENCES tickets(id) ON DELETE SET NULL,
  type VARCHAR(50) NOT NULL,
  title VARCHAR(255) NOT NULL,
  body TEXT,
  channels "NotificationChannel"[] DEFAULT ARRAY['IN_APP']::"NotificationChannel"[],
  payload JSONB DEFAULT '{}',
  sent_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_ticket ON notifications(ticket_id);
CREATE INDEX idx_notifications_unread ON notifications(user_id, read_at) WHERE read_at IS NULL;
-- Audit logs
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id),
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(50) NOT NULL,
  resource_id UUID,
  old_values JSONB,
  new_values JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX idx_audit_logs_created ON audit_logs(created_at DESC);
-- Push subscriptions for web push
CREATE TABLE push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh_key TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, endpoint)
);
CREATE INDEX idx_push_subscriptions_user ON push_subscriptions(user_id);
-- OTP verification codes
CREATE TABLE otp_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone VARCHAR(20) NOT NULL,
  code VARCHAR(6) NOT NULL,
  purpose VARCHAR(50) NOT NULL DEFAULT 'login',
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_otp_phone ON otp_codes(phone);
CREATE INDEX idx_otp_expires ON otp_codes(expires_at) WHERE consumed_at IS NULL;
-- Offline sync queue (for field crew PWA)
CREATE TABLE offline_sync_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crew_id UUID NOT NULL REFERENCES users(id),
  operation_type VARCHAR(50) NOT NULL,
  payload JSONB NOT NULL,
  status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'synced', 'failed')),
  retries INTEGER DEFAULT 0,
  last_error TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  synced_at TIMESTAMPTZ
);
CREATE INDEX idx_offline_queue_crew ON offline_sync_queue(crew_id);
CREATE INDEX idx_offline_queue_status ON offline_sync_queue(status);
-- Functions and triggers
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_departments_updated_at BEFORE UPDATE ON departments FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_categories_updated_at BEFORE UPDATE ON categories FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_tickets_updated_at BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
-- Function to generate ticket number
CREATE OR REPLACE FUNCTION generate_ticket_number()
RETURNS TRIGGER AS $$
DECLARE
  year TEXT := TO_CHAR(NOW(), 'YYYY');
  seq INTEGER;
BEGIN
  SELECT COALESCE(MAX(CAST(SUBSTRING(ticket_number FROM '\d+$') AS INTEGER)), 0) + 1
  INTO seq
  FROM tickets
  WHERE ticket_number LIKE 'CP-' || year || '-%';
  NEW.ticket_number := 'CP-' || year || '-' || LPAD(seq::TEXT, 6, '0');
  RETURN NEW;
END;
$$ language 'plpgsql';
CREATE TRIGGER generate_ticket_number_trigger
BEFORE INSERT ON tickets
FOR EACH ROW
WHEN (NEW.ticket_number IS NULL)
EXECUTE FUNCTION generate_ticket_number();
-- Function to calculate SLA due date
CREATE OR REPLACE FUNCTION calculate_sla_due(category_id UUID, priority "TicketPriority", from_time TIMESTAMPTZ DEFAULT NOW())
RETURNS TIMESTAMPTZ AS $$
DECLARE
  hours INTEGER;
BEGIN
  SELECT resolution_hours INTO hours
  FROM sla_policies
  WHERE category_id = calculate_sla_due.category_id
    AND priority = calculate_sla_due.priority
    AND is_active = true;
  IF hours IS NULL THEN
    SELECT sla_hours->>priority INTO hours
    FROM categories
    WHERE id = calculate_sla_due.category_id;
    hours := COALESCE(hours::INTEGER, 120);
  END IF;
  RETURN from_time + (hours || ' hours')::INTERVAL;
END;
$$ language 'plpgsql';
-- Function to check if point is within department polygon
CREATE OR REPLACE FUNCTION find_department_by_location(lat DECIMAL, lon DECIMAL)
RETURNS TABLE(department_id UUID, slug VARCHAR, name VARCHAR, confidence DECIMAL) AS $$
BEGIN
  RETURN QUERY
  SELECT d.id, d.slug, d.name,
         CASE 
           WHEN d.ward_polygon IS NOT NULL AND ST_Contains(d.ward_polygon, ST_SetSRID(ST_MakePoint(lon, lat), 4326)) THEN 0.9
           WHEN d.zone_polygon IS NOT NULL AND ST_Contains(d.zone_polygon, ST_SetSRID(ST_MakePoint(lon, lat), 4326)) THEN 0.7
           WHEN d.asset_polygons IS NOT NULL AND EXISTS (
             SELECT 1 FROM jsonb_array_elements(d.asset_polygons) AS ap(poly)
             WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::TEXT), ST_SetSRID(ST_MakePoint(lon, lat), 4326))
           ) THEN 0.5
           ELSE 0.3
         END AS confidence
  FROM departments d
  WHERE d.is_active = true
    AND (
      (d.ward_polygon IS NOT NULL AND ST_Contains(d.ward_polygon, ST_SetSRID(ST_MakePoint(lon, lat), 4326)))
      OR (d.zone_polygon IS NOT NULL AND ST_Contains(d.zone_polygon, ST_SetSRID(ST_MakePoint(lon, lat), 4326)))
      OR (d.asset_polygons IS NOT NULL AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(d.asset_polygons) AS ap(poly)
        WHERE ST_Contains(ST_GeomFromGeoJSON(ap.poly::TEXT), ST_SetSRID(ST_MakePoint(lon, lat), 4326))
      ))
    )
  ORDER BY confidence DESC
  LIMIT 1;
END;
$$ language 'plpgsql';
-- Function to find nearby open tickets for deduplication
CREATE OR REPLACE FUNCTION find_nearby_tickets(lat DECIMAL, lon DECIMAL,  exclude_ticket UUID DEFAULT NULL)
RETURNS TABLE(
  ticket_id UUID,
  ticket_number VARCHAR,
  distance_meters DECIMAL,
  semantic_similarity DECIMAL,
  status "TicketStatus"
) AS $$
BEGIN
  RETURN QUERY
  SELECT t.id, t.ticket_number,
         ST_Distance(t.location::GEOGRAPHY, ST_SetSRID(ST_MakePoint(lon, lat), 4326)::GEOGRAPHY) AS distance_meters,
         1 - (t.embeddings <=> embedding) AS semantic_similarity,
         t.status
  FROM tickets t
  WHERE t.canonical_ticket_id IS NULL
    AND t.status <> 'CLOSED'
    AND t.status <> 'CANCELLED'
    AND (exclude_ticket IS NULL OR t.id <> exclude_ticket)
    AND ST_DWithin(t.location::GEOGRAPHY, ST_SetSRID(ST_MakePoint(lon, lat), 4326)::GEOGRAPHY, 30)
    AND t.embeddings IS NOT NULL
    AND 1 - (t.embeddings <=> embedding) >= 0.82
  ORDER BY distance_meters ASC, semantic_similarity DESC
  LIMIT 5;
END;
$$ language 'plpgsql';
-- Function to update ticket priority based on report count
CREATE OR REPLACE FUNCTION update_ticket_priority(ticket_id UUID)
RETURNS VOID AS $$
DECLARE
  rcount INTEGER;
  new_priority "TicketPriority";
BEGIN
  SELECT report_count INTO rcount FROM tickets WHERE id = ticket_id;
  CASE
    WHEN rcount >= 10 THEN new_priority := 'CRITICAL';
    WHEN rcount >= 5 THEN new_priority := 'HIGH';
    WHEN rcount >= 2 THEN new_priority := 'STANDARD';
    ELSE new_priority := 'LOW';
  END CASE;
  UPDATE tickets SET priority = new_priority, updated_at = NOW() WHERE id = ticket_id;
END;
$$ language 'plpgsql';
-- Trigger to update priority on report_count change
CREATE OR REPLACE FUNCTION trigger_update_priority()
RETURNS TRIGGER AS $$
BEGIN
  IF OLD.report_count IS DISTINCT FROM NEW.report_count THEN
    PERFORM update_ticket_priority(NEW.id);
  END IF;
  RETURN NEW;
END;
$$ language 'plpgsql';
CREATE TRIGGER ticket_report_count_change
AFTER UPDATE OF report_count ON tickets
FOR EACH ROW
EXECUTE FUNCTION trigger_update_priority();
-- View for ticket with full details
CREATE VIEW ticket_details AS
SELECT 
  t.*,
  d.name AS department_name,
  d.slug AS department_slug,
  c.name AS category_name,
  c.slug AS category_slug,
  u.name AS creator_name,
  u.phone AS creator_phone,
  ac.name AS assigned_crew_name,
  asv.name AS assigned_supervisor_name,
  (
    SELECT json_agg(json_build_object(
      'user_id', tr.user_id,
      'name', u2.name,
      'is_original', tr.is_original_reporter,
      'verified_at', tr.verified_at,
      'vote', tr.verification_vote
    ))
    FROM ticket_reporters tr
    JOIN users u2 ON u2.id = tr.user_id
    WHERE tr.ticket_id = t.id
  ) AS reporters,
  (
    SELECT json_agg(json_build_object(
      'id', m.id,
      'type', m.type,
      's3_key', m.s3_key,
      'thumbnail_s3_key', m.thumbnail_s3_key,
      'is_field_proof', m.is_field_proof,
      'verification_result', m.verification_result,
      'captured_at', m.captured_at
    ))
    FROM media m
    WHERE m.ticket_id = t.id
  ) AS media_files
FROM tickets t
LEFT JOIN departments d ON d.id = t.department_id
LEFT JOIN categories c ON c.id = t.category_id
LEFT JOIN users u ON u.id = t.created_by
LEFT JOIN users ac ON ac.id = t.assigned_crew_id
LEFT JOIN users asv ON asv.id = t.assigned_supervisor_id;
-- View for department dashboard
CREATE VIEW department_dashboard AS
SELECT 
  d.id AS department_id,
  d.slug,
  d.name,
  COUNT(t.id) FILTER (WHERE t.status NOT IN ('CLOSED', 'CANCELLED')) AS open_tickets,
  COUNT(t.id) FILTER (WHERE t.status = 'TRIAGEQUEUE') AS triage_queue,
  COUNT(t.id) FILTER (WHERE t.status = 'PENDINGCITIZENVERIFICATION') AS pending_verification,
  COUNT(t.id) FILTER (WHERE t.sla_due_at < NOW() AND t.status NOT IN ('CLOSED', 'CANCELLED')) AS sla_breaches,
  COUNT(t.id) FILTER (WHERE t.status = 'CLOSED' AND t.closed_at > NOW() - INTERVAL '30 days') AS closed_last_30d,
  AVG(EXTRACT(EPOCH FROM (t.closed_at - t.created_at))/3600) FILTER (WHERE t.status = 'CLOSED' AND t.closed_at > NOW() - INTERVAL '30 days') AS avg_resolution_hours,
  ds.overall_score
FROM departments d
LEFT JOIN tickets t ON t.department_id = d.id
LEFT JOIN LATERAL (
  SELECT overall_score FROM department_scores 
  WHERE department_id = d.id 
  ORDER BY period_start DESC LIMIT 1
) ds ON true
WHERE d.is_active = true
GROUP BY d.id, d.slug, d.name, ds.overall_score;
-- Insert default departments
INSERT INTO departments (slug, name, description, contact_email, sla_config) VALUES
('roads', 'Roads & Infrastructure', 'Potholes, road damage, sidewalk issues', 'roads@city.gov', '{"Critical": 12, "High": 24, "Standard": 72}'),
('sanitation', 'Sanitation & Waste', 'Garbage collection, illegal dumping, sewage', 'sanitation@city.gov', '{"Critical": 6, "High": 12, "Standard": 48}'),
('water', 'Water Supply', 'Leaks, contamination, pressure issues', 'water@city.gov', '{"Critical": 4, "High": 8, "Standard": 24}'),
('electricity', 'Electricity & Lighting', 'Street lights, power outages, transformers', 'electricity@city.gov', '{"Critical": 2, "High": 6, "Standard": 24}'),
('parks', 'Parks & Recreation', 'Park maintenance, playground equipment, trees', 'parks@city.gov', '{"Critical": 24, "High": 72, "Standard": 168}'),
('traffic', 'Traffic & Transport', 'Signals, signage, road markings', 'traffic@city.gov', '{"Critical": 4, "High": 12, "Standard": 48}'),
('buildings', 'Buildings & Property', 'Municipal building issues, encroachments', 'buildings@city.gov', '{"Critical": 24, "High": 72, "Standard": 168}')
ON CONFLICT (slug) DO NOTHING;
-- Insert default categories
INSERT INTO categories (department_id, slug, name, description, icon, sla_hours, requires_field_proof)
SELECT d.id, c.slug, c.name, c.description, c.icon, c.sla_hours::jsonb, c.requires_field_proof
FROM departments d
CROSS JOIN (VALUES
  ('roads', 'pothole', 'Pothole', 'Road surface damage', 'pothole', '{"Critical": 12, "High": 24, "Standard": 72, "Low": 168}', true),
  ('roads', 'sidewalk', 'Sidewalk Damage', 'Cracked or broken sidewalks', 'sidewalk', '{"Critical": 24, "High": 48, "Standard": 168, "Low": 720}', true),
  ('sanitation', 'garbage', 'Missed Garbage Collection', 'Scheduled pickup not collected', 'trash', '{"Critical": 6, "High": 12, "Standard": 48, "Low": 168}', true),
  ('sanitation', 'dumping', 'Illegal Dumping', 'Unauthorized waste disposal', 'dumping', '{"Critical": 12, "High": 24, "Standard": 72, "Low": 168}', true),
  ('water', 'leak', 'Water Leak', 'Visible water leakage', 'droplet', '{"Critical": 4, "High": 8, "Standard": 24, "Low": 72}', true),
  ('water', 'quality', 'Water Quality', 'Discoloration, odor, contamination', 'water-quality', '{"Critical": 2, "High": 4, "Standard": 12, "Low": 48}', true),
  ('electricity', 'streetlight', 'Street Light Out', 'Non-functional street light', 'lightbulb', '{"Critical": 24, "High": 48, "Standard": 168, "Low": 720}', true),
  ('electricity', 'outage', 'Power Outage', 'Area power failure', 'power', '{"Critical": 2, "High": 4, "Standard": 12, "Low": 48}', true),
  ('parks', 'playground', 'Playground Equipment', 'Broken or unsafe equipment', 'playground', '{"Critical": 24, "High": 72, "Standard": 168, "Low": 720}', true),
  ('parks', 'tree', 'Tree Hazard', 'Fallen or dangerous tree', 'tree', '{"Critical": 6, "High": 12, "Standard": 48, "Low": 168}', true),
  ('traffic', 'signal', 'Traffic Signal', 'Malfunctioning traffic signal', 'signal', '{"Critical": 4, "High": 12, "Standard": 48, "Low": 168}', true),
  ('traffic', 'signage', 'Missing Signage', 'Missing or damaged road signs', 'sign', '{"Critical": 24, "High": 48, "Standard": 168, "Low": 720}', true)
) AS c(dept_slug, slug, name, description, icon, sla_hours, requires_field_proof)
WHERE d.slug = c.dept_slug
ON CONFLICT (department_id, slug) DO NOTHING;
-- Insert default SLA policies
INSERT INTO sla_policies (category_id, priority, response_hours, resolution_hours, l1_escalation_hours, l2_escalation_hours, l3_escalation_hours)
SELECT c.id, v.priority::"TicketPriority", v.response_hours, v.resolution_hours, v.l1_escalation_hours, v.l2_escalation_hours, v.l3_escalation_hours
FROM categories c
CROSS JOIN (VALUES
  ('CRITICAL', 1, 12, 2, 6, 12),
  ('HIGH', 2, 24, 4, 12, 24),
  ('STANDARD', 4, 72, 8, 24, 48),
  ('LOW', 8, 168, 24, 48, 168)
) AS v(priority, response_hours, resolution_hours, l1_escalation_hours, l2_escalation_hours, l3_escalation_hours)
ON CONFLICT (category_id, priority) DO NOTHING;
-- Create admin user (password: admin123 - should be changed in production)
INSERT INTO users (phone, email, name, role, phone_verified_at, is_active)
VALUES ('+15550000000', 'admin@city.gov', 'System Administrator', 'ADMIN', NOW(), true)
ON CONFLICT (phone) DO NOTHING;

-- Priority keywords table & default seeds (emergency + everyday layman words)
CREATE TABLE IF NOT EXISTS priority_keywords (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  keyword VARCHAR(100) UNIQUE NOT NULL,
  priority "TicketPriority" NOT NULL DEFAULT 'CRITICAL',
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_priority_keywords_active ON priority_keywords(is_active);

INSERT INTO priority_keywords (keyword, priority) VALUES
  -- Critical / Emergency hazards
  ('emergency', 'CRITICAL'),
  ('danger', 'CRITICAL'),
  ('dangerous', 'CRITICAL'),
  ('urgent', 'CRITICAL'),
  ('immediate', 'CRITICAL'),
  ('fire', 'CRITICAL'),
  ('gas leak', 'CRITICAL'),
  ('live wire', 'CRITICAL'),
  ('electric shock', 'CRITICAL'),
  ('electrocuted', 'CRITICAL'),
  ('sparking', 'CRITICAL'),
  ('short circuit', 'CRITICAL'),
  ('open manhole', 'CRITICAL'),
  ('manhole', 'CRITICAL'),
  ('collapsed', 'CRITICAL'),
  ('collapse', 'CRITICAL'),
  ('sinkhole', 'CRITICAL'),
  ('flood', 'CRITICAL'),
  ('flooding', 'CRITICAL'),
  ('burst pipe', 'CRITICAL'),
  ('accident', 'CRITICAL'),
  ('fallen tree', 'CRITICAL'),
  ('tree fell', 'CRITICAL'),
  -- High priority / common layman complaints
  ('broken', 'HIGH'),
  ('outage', 'HIGH'),
  ('no power', 'HIGH'),
  ('power cut', 'HIGH'),
  ('no light', 'HIGH'),
  ('no water', 'HIGH'),
  ('water cut', 'HIGH'),
  ('sewage', 'HIGH'),
  ('sewer', 'HIGH'),
  ('overflow', 'HIGH'),
  ('overflowing', 'HIGH'),
  ('blocked', 'HIGH'),
  ('clogged', 'HIGH'),
  ('jammed', 'HIGH'),
  ('stink', 'HIGH'),
  ('bad smell', 'HIGH'),
  ('foul smell', 'HIGH'),
  ('dirty water', 'HIGH'),
  ('contaminated', 'HIGH'),
  ('leak', 'HIGH'),
  ('leaking', 'HIGH'),
  ('pothole', 'HIGH'),
  ('big hole', 'HIGH'),
  ('deep hole', 'HIGH'),
  ('signal not working', 'HIGH'),
  ('traffic jam', 'HIGH'),
  ('garbage pile', 'HIGH'),
  ('trash pile', 'HIGH'),
  ('dark street', 'HIGH'),
  ('spark', 'HIGH'),
  ('exposed wire', 'HIGH'),
  -- Standard everyday words
  ('garbage', 'STANDARD'),
  ('trash', 'STANDARD'),
  ('rubbish', 'STANDARD'),
  ('litter', 'STANDARD'),
  ('dustbin', 'STANDARD'),
  ('streetlight', 'STANDARD'),
  ('street light', 'STANDARD'),
  ('sidewalk', 'STANDARD'),
  ('footpath', 'STANDARD'),
  ('drain', 'STANDARD'),
  ('signage', 'STANDARD'),
  ('playground', 'STANDARD'),
  ('smell', 'STANDARD'),
  ('waterlogging', 'STANDARD')
ON CONFLICT (keyword) DO NOTHING;








