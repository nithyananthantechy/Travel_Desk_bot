import { query } from './pool';
import type { UserPreference } from '../types';
import type { TravelType } from '../config';

export async function getPreferences(userId: string, travelType: TravelType): Promise<UserPreference[]> {
  const { rows } = await query<UserPreference>(
    'SELECT * FROM user_preferences WHERE user_id = $1 AND travel_type = $2',
    [userId, travelType]
  );
  return rows;
}

export async function setPreference(
  userId: string,
  travelType: TravelType,
  key: string,
  value: string
): Promise<UserPreference> {
  const { rows } = await query<UserPreference>(
    `INSERT INTO user_preferences (user_id, travel_type, preference_key, preference_value)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, travel_type, preference_key) DO UPDATE SET preference_value = $4
     RETURNING *`,
    [userId, travelType, key, value]
  );
  return rows[0];
}
