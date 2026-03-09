import { createReminder } from '../db/reminders';
import { addHours, addDays, parseDate } from '../utils/dateUtils';
import type { TravelRequest } from '../types';
import type { TravelType } from '../config';

export async function scheduleRemindersForRequest(
  request: TravelRequest,
  slackUserId: string
): Promise<void> {
  const payload = request.request_payload as Record<string, string>;
  const travelDate = payload.travel_date ? parseDate(payload.travel_date) : null;
  if (!travelDate) return;

  const base = new Date(travelDate);
  base.setHours(0, 0, 0, 0);

  switch (request.travel_type as TravelType) {
    case 'flight': {
      const dayBefore = addDays(base, -1);
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'web_checkin',
        slackUserId,
        scheduledAt: addHours(dayBefore, 18),
      });
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'boarding_pass',
        slackUserId,
        scheduledAt: addHours(base, 6),
      });
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'airport_arrival',
        slackUserId,
        scheduledAt: addHours(base, 4),
        payload: { time: '2–3 hours before departure' },
      });
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'terminal_gate',
        slackUserId,
        scheduledAt: addHours(base, 2),
      });
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'weather_alert',
        slackUserId,
        scheduledAt: addDays(base, -1),
        payload: { summary: 'Check weather at destination' },
      });
      break;
    }
    case 'train': {
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'train_chart',
        slackUserId,
        scheduledAt: addDays(base, -1),
      });
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'train_departure',
        slackUserId,
        scheduledAt: addHours(base, -1),
        payload: { time: '1 hour before' },
      });
      break;
    }
    case 'bus': {
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'bus_boarding',
        slackUserId,
        scheduledAt: addHours(base, -1),
        payload: { time: '1 hour before', location: payload.origin ?? 'boarding point' },
      });
      break;
    }
    case 'cab': {
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'cab_pickup',
        slackUserId,
        scheduledAt: addHours(base, -1),
        payload: { time: '1 hour before', address: payload.cab_pickup_address ?? 'pickup address' },
      });
      break;
    }
    case 'hotel': {
      const checkIn = payload.hotel_check_in ? parseDate(payload.hotel_check_in) : base;
      await createReminder({
        travelRequestId: request.id,
        reminderType: 'hotel_checkin',
        slackUserId,
        scheduledAt: addHours(checkIn, 10),
        payload: { date: payload.hotel_check_in },
      });
      break;
    }
    default:
      break;
  }
}
