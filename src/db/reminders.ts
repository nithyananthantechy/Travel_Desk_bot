import { query } from './pool';
import type { Reminder } from '../types';

export async function createReminder(params: {
  travelRequestId: string;
  reminderType: string;
  slackUserId: string;
  slackChannelId?: string | null;
  scheduledAt: Date;
  payload?: Record<string, unknown> | null;
}): Promise<Reminder> {
  const { rows } = await query<Reminder>(
    `INSERT INTO reminders (travel_request_id, reminder_type, slack_user_id, slack_channel_id, scheduled_at, payload)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [
      params.travelRequestId,
      params.reminderType,
      params.slackUserId,
      params.slackChannelId ?? null,
      params.scheduledAt,
      params.payload ? JSON.stringify(params.payload) : null,
    ]
  );
  return rows[0];
}

export async function getDueReminders(before: Date): Promise<Reminder[]> {
  const { rows } = await query<Reminder>(
    'SELECT * FROM reminders WHERE sent_at IS NULL AND scheduled_at <= $1 ORDER BY scheduled_at ASC',
    [before]
  );
  return rows;
}

export async function markReminderSent(id: string): Promise<void> {
  await query('UPDATE reminders SET sent_at = now() WHERE id = $1', [id]);
}

export async function getRemindersByRequestId(travelRequestId: string): Promise<Reminder[]> {
  const { rows } = await query<Reminder>(
    'SELECT * FROM reminders WHERE travel_request_id = $1 ORDER BY scheduled_at ASC',
    [travelRequestId]
  );
  return rows;
}
