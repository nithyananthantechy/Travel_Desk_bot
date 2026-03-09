import { query } from '../db/pool';
import { config } from '../config';
import type { RequestPayload } from '../types';
import type { TravelType } from '../config';

export interface PolicyCheckResult {
  allowed: boolean;
  message?: string;
}

export async function getPolicyValue(key: string): Promise<number> {
  const { rows } = await query<{ rule_value: string }>(
    'SELECT rule_value FROM policy_rules WHERE rule_key = $1',
    [key]
  );
  if (rows[0]) {
    const v = rows[0].rule_value as unknown;
    if (typeof v === 'number' && !isNaN(v)) return v;
    return parseInt(String(v), 10) || 0;
  }
  switch (key) {
    case 'economy_limit_cents':
      return config.policy.economyLimitCents;
    case 'business_limit_cents':
      return config.policy.businessLimitCents;
    case 'hotel_daily_limit_cents':
      return config.policy.hotelDailyLimitCents;
    case 'hotel_vip_daily_limit_cents':
      return config.policy.hotelVipDailyLimitCents;
    case 'sla_normal_minutes':
      return config.sla.normalMinutes;
    case 'sla_vip_minutes':
      return config.sla.vipMinutes;
    default:
      return 0;
  }
}

export async function checkCostPolicy(
  travelType: TravelType,
  payload: RequestPayload,
  estimatedCostCents: number,
  isVip: boolean
): Promise<PolicyCheckResult> {
  if (travelType === 'flight') {
    const flightClass = (payload.class || 'economy').toLowerCase();
    const limit =
      flightClass === 'business'
        ? await getPolicyValue('business_limit_cents')
        : await getPolicyValue('economy_limit_cents');
    if (estimatedCostCents > limit) {
      return {
        allowed: false,
        message: `Estimated cost exceeds policy limit for ${flightClass} (max ${limit / 100} INR)`,
      };
    }
  }
  if (travelType === 'hotel' && payload.hotel_check_in && payload.hotel_check_out) {
    const limit = isVip
      ? await getPolicyValue('hotel_vip_daily_limit_cents')
      : await getPolicyValue('hotel_daily_limit_cents');
    const checkIn = new Date(payload.hotel_check_in);
    const checkOut = new Date(payload.hotel_check_out);
    const nights = Math.max(1, Math.ceil((checkOut.getTime() - checkIn.getTime()) / (24 * 60 * 60 * 1000)));
    const maxTotal = limit * nights;
    if (estimatedCostCents > maxTotal) {
      return {
        allowed: false,
        message: `Hotel cost exceeds policy (max ${limit / 100} INR per night × ${nights} nights)`,
      };
    }
  }
  return { allowed: true };
}
