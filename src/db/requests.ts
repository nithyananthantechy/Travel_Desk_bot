import { query } from './pool';
import type { TravelRequest, RequestPayload } from '../types';
import type { TravelType, RequestStatus } from '../config';
function requestNumber(): string {
  return 'TR-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase();
}

export async function createRequest(params: {
  requesterId: string;
  travelType: TravelType;
  priority: 'normal' | 'vip';
  requestPayload: RequestPayload;
  estimatedCostCents?: number | null;
  managerSlackId?: string | null;
  slackChannelId?: string | null;
  slackThreadTs?: string | null;
  slaDueAt?: Date | null;
}): Promise<TravelRequest> {
  const reqNum = requestNumber();
  const isVip = params.priority === 'vip';
  const status = isVip ? 'manager_approved' : 'submitted'; // VIP bypasses manager approval
  const { rows } = await query<TravelRequest>(
    `INSERT INTO travel_requests (
      request_number, requester_id, travel_type, priority, request_payload,
      estimated_cost_cents, status, manager_slack_id, slack_channel_id, slack_thread_ts, sla_due_at, freshservice_ticket_id
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *`,
    [
      reqNum,
      params.requesterId,
      params.travelType,
      params.priority,
      JSON.stringify(params.requestPayload),
      params.estimatedCostCents ?? null,
      status,
      params.managerSlackId ?? null,
      params.slackChannelId ?? null,
      params.slackThreadTs ?? null,
      params.slaDueAt ?? null,
      null // newly created, not yet synced
    ]
  );
  return rows[0];
}

export async function getRequestById(id: string): Promise<TravelRequest | null> {
  const { rows } = await query<TravelRequest>('SELECT * FROM travel_requests WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function getRequestByNumber(requestNumber: string): Promise<TravelRequest | null> {
  const { rows } = await query<TravelRequest>('SELECT * FROM travel_requests WHERE request_number = $1', [
    requestNumber,
  ]);
  return rows[0] ?? null;
}

export async function getRequestsByRequester(requesterId: string): Promise<TravelRequest[]> {
  const { rows } = await query<TravelRequest>(
    'SELECT * FROM travel_requests WHERE requester_id = $1 ORDER BY created_at DESC',
    [requesterId]
  );
  return rows;
}

export async function getRequestsPendingManagerApproval(managerSlackId: string): Promise<TravelRequest[]> {
  const { rows } = await query<TravelRequest>(
    "SELECT * FROM travel_requests WHERE manager_slack_id = $1 AND status = 'submitted' ORDER BY created_at ASC",
    [managerSlackId]
  );
  return rows;
}

export async function getRequestsPendingTravelDesk(): Promise<TravelRequest[]> {
  const { rows } = await query<TravelRequest>(
    `SELECT * FROM travel_requests WHERE status IN ('manager_approved', 'travel_desk_assigned')
     ORDER BY priority DESC, sla_due_at ASC NULLS LAST`
  );
  return rows;
}

export async function updateRequestStatus(
  id: string,
  status: RequestStatus,
  extra: {
    approved_at?: Date | null;
    rejection_reason?: string | null;
    travel_desk_slack_id?: string | null;
    assigned_at?: Date | null;
    booked_at?: Date | null;
    ticket_uploaded_at?: Date | null;
    pnr_encrypted?: string | null;
    escalated_at?: Date | null;
    freshservice_ticket_id?: string | null;
  } = {}
): Promise<TravelRequest | null> {
  const updates: string[] = ['status = $1', 'updated_at = now()'];
  const values: unknown[] = [status];
  let idx = 2;
  if (extra.approved_at !== undefined) {
    updates.push(`approved_at = $${idx}`);
    values.push(extra.approved_at);
    idx++;
  }
  if (extra.rejection_reason !== undefined) {
    updates.push(`rejection_reason = $${idx}`);
    values.push(extra.rejection_reason);
    idx++;
  }
  if (extra.travel_desk_slack_id !== undefined) {
    updates.push(`travel_desk_slack_id = $${idx}`);
    values.push(extra.travel_desk_slack_id);
    idx++;
  }
  if (extra.assigned_at !== undefined) {
    updates.push(`assigned_at = $${idx}`);
    values.push(extra.assigned_at);
    idx++;
  }
  if (extra.booked_at !== undefined) {
    updates.push(`booked_at = $${idx}`);
    values.push(extra.booked_at);
    idx++;
  }
  if (extra.ticket_uploaded_at !== undefined) {
    updates.push(`ticket_uploaded_at = $${idx}`);
    values.push(extra.ticket_uploaded_at);
    idx++;
  }
  if (extra.pnr_encrypted !== undefined) {
    updates.push(`pnr_encrypted = $${idx}`);
    values.push(extra.pnr_encrypted);
    idx++;
  }
  if (extra.escalated_at !== undefined) {
    updates.push(`escalated_at = $${idx}`);
    values.push(extra.escalated_at);
    idx++;
  }
  if (extra.freshservice_ticket_id !== undefined) {
    updates.push(`freshservice_ticket_id = $${idx}`);
    values.push(extra.freshservice_ticket_id);
    idx++;
  }
  values.push(id);
  const { rows } = await query<TravelRequest>(
    `UPDATE travel_requests SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
    values
  );
  return rows[0] ?? null;
}

// Fix typo: travel_desk_id -> travel_desk_slack_id in extra
export async function updateRequest(
  id: string,
  updates: Partial<{
    status: RequestStatus;
    approved_at: Date | null;
    rejection_reason: string | null;
    travel_desk_slack_id: string | null;
    assigned_at: Date | null;
    booked_at: Date | null;
    ticket_uploaded_at: Date | null;
    pnr_encrypted: string | null;
    escalated_at: Date | null;
    freshservice_ticket_id: string | null;
  }>
): Promise<TravelRequest | null> {
  const setClause: string[] = [];
  const values: unknown[] = [];
  let i = 1;
  if (updates.status !== undefined) {
    setClause.push(`status = $${i++}`);
    values.push(updates.status);
  }
  if (updates.approved_at !== undefined) {
    setClause.push(`approved_at = $${i++}`);
    values.push(updates.approved_at);
  }
  if (updates.rejection_reason !== undefined) {
    setClause.push(`rejection_reason = $${i++}`);
    values.push(updates.rejection_reason);
  }
  if (updates.travel_desk_slack_id !== undefined) {
    setClause.push(`travel_desk_slack_id = $${i++}`);
    values.push(updates.travel_desk_slack_id);
  }
  if (updates.assigned_at !== undefined) {
    setClause.push(`assigned_at = $${i++}`);
    values.push(updates.assigned_at);
  }
  if (updates.booked_at !== undefined) {
    setClause.push(`booked_at = $${i++}`);
    values.push(updates.booked_at);
  }
  if (updates.ticket_uploaded_at !== undefined) {
    setClause.push(`ticket_uploaded_at = $${i++}`);
    values.push(updates.ticket_uploaded_at);
  }
  if (updates.pnr_encrypted !== undefined) {
    setClause.push(`pnr_encrypted = $${i++}`);
    values.push(updates.pnr_encrypted);
  }
  if (updates.escalated_at !== undefined) {
    setClause.push(`escalated_at = $${i++}`);
    values.push(updates.escalated_at);
  }
  if (updates.freshservice_ticket_id !== undefined) {
    setClause.push(`freshservice_ticket_id = $${i++}`);
    values.push(updates.freshservice_ticket_id);
  }
  if (setClause.length === 0) return getRequestById(id);
  setClause.push('updated_at = now()');
  values.push(id);
  const { rows } = await query<TravelRequest>(
    `UPDATE travel_requests SET ${setClause.join(', ')} WHERE id = $${i} RETURNING *`,
    values
  );
  return rows[0] ?? null;
}

export async function getOverdueSlaRequests(): Promise<TravelRequest[]> {
  const { rows } = await query<TravelRequest>(
    `SELECT * FROM travel_requests
     WHERE sla_due_at IS NOT NULL AND sla_due_at < now() AND escalated_at IS NULL
     AND status IN ('submitted', 'manager_approved', 'travel_desk_assigned')`
  );
  return rows;
}

export async function getRequestsByUserId(userId: string): Promise<TravelRequest[]> {
  const { rows } = await query<TravelRequest>(
    `SELECT * FROM travel_requests
     WHERE requester_id = $1
     ORDER BY created_at DESC LIMIT 50`,
    [userId]
  );
  return rows;
}
