import { query } from './pool';
import type { User } from '../types';
import type { UserRole } from '../config';

export async function getOrCreateUser(params: {
  slackUserId: string;
  slackTeamId: string;
  email?: string | null;
  displayName?: string | null;
  role?: UserRole;
}): Promise<User> {
  const { rows } = await query<User>(
    `INSERT INTO users (slack_user_id, slack_team_id, email, display_name, role)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (slack_user_id) DO UPDATE SET
       email = COALESCE(EXCLUDED.email, users.email),
       display_name = COALESCE(EXCLUDED.display_name, users.display_name),
       updated_at = now()
     RETURNING *`,
    [
      params.slackUserId,
      params.slackTeamId,
      params.email ?? null,
      params.displayName ?? null,
      params.role ?? 'employee',
    ]
  );
  return rows[0];
}

export async function getUserBySlackId(slackUserId: string): Promise<User | null> {
  const { rows } = await query<User>('SELECT * FROM users WHERE slack_user_id = $1 AND is_active = true', [
    slackUserId,
  ]);
  return rows[0] ?? null;
}

export async function getUserById(id: string): Promise<User | null> {
  const { rows } = await query<User>('SELECT * FROM users WHERE id = $1 AND is_active = true', [id]);
  return rows[0] ?? null;
}

export async function setUserRole(slackUserId: string, role: UserRole): Promise<User | null> {
  const { rows } = await query<User>(
    'UPDATE users SET role = $1, updated_at = now() WHERE slack_user_id = $2 RETURNING *',
    [role, slackUserId]
  );
  return rows[0] ?? null;
}

export async function setEmergencyContact(slackUserId: string, contact: string): Promise<void> {
  await query(
    'UPDATE users SET emergency_contact = $1, updated_at = now() WHERE slack_user_id = $2',
    [contact, slackUserId]
  );
}

export async function getManagers(): Promise<User[]> {
  const { rows } = await query<User>("SELECT * FROM users WHERE role = 'manager' AND is_active = true");
  return rows;
}

export async function getTravelDeskUsers(): Promise<User[]> {
  const { rows } = await query<User>("SELECT * FROM users WHERE role = 'travel_desk' AND is_active = true");
  return rows;
}
