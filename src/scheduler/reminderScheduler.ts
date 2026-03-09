import cron from 'node-cron';
import { App } from '@slack/bolt';
import { getDueReminders, markReminderSent } from '../db/reminders';
import { getRequestById } from '../db/requests';
import { logger } from '../utils/logger';
import { isValidSlackId } from '../utils/slackUtils';

const REMINDER_MESSAGES: Record<string, (payload: Record<string, unknown>) => string> = {
  web_checkin: () => '✈️ Reminder: Web check-in is now open for your flight. Please complete check-in online.',
  missed_checkin: () => '⚠️ You may have missed web check-in. Please check with the airline or complete at the airport.',
  boarding_pass: () => '📋 Please collect your boarding pass (print or download to wallet).',
  airport_arrival: (p) => `🕐 Suggested arrival at airport: ${p?.time ?? '2–3 hours before departure'}.`,
  terminal_gate: (p) => `📍 Terminal: ${p?.terminal ?? '—'}, Gate: ${p?.gate ?? '—'}. Check screens at airport.`,
  weather_alert: (p) => `🌤 Weather at destination: ${p?.summary ?? 'Check weather before travel.'}`,
  delay_alert: (p) => `⏱ Delay update: ${p?.message ?? 'Check flight status.'}`,
  cab_pickup: (p) => `🚗 Cab reminder: Pickup at ${p?.time ?? 'scheduled time'} - ${p?.address ?? 'your address'}.`,
  hotel_checkin: (p) => `🏨 Hotel check-in reminder: ${p?.date ?? 'today'}. Have ID and booking confirmation ready.`,
  train_chart: () => '🚂 Train chart is prepared. Check your PNR for coach and seat.',
  train_departure: (p) => `🚂 Train departure reminder: ${p?.time ?? 'Check your timing'}.`,
  bus_boarding: (p) => `🚌 Bus boarding reminder: ${p?.time ?? 'at scheduled time'} - ${p?.location ?? 'boarding point'}.`,
};

export function startReminderScheduler(slackApp: App): void {
  cron.schedule('* * * * *', async () => {
    try {
      const due = await getDueReminders(new Date());
      for (const r of due) {
        // Skip reminder if the stored slack_user_id is not a valid Slack user/channel ID
        if (!isValidSlackId(r.slack_user_id)) {
          logger.warn('Skipping reminder with invalid slack_user_id — marking sent to clear it', {
            reminderId: r.id,
            slackUserId: r.slack_user_id,
          });
          await markReminderSent(r.id);
          continue;
        }
        const messageFn = REMINDER_MESSAGES[r.reminder_type] ?? (() => `Reminder: ${r.reminder_type}`);
        const text = messageFn((r.payload as Record<string, unknown>) ?? {});
        try {
          await slackApp.client.chat.postMessage({
            channel: r.slack_user_id,
            text,
          });
          await markReminderSent(r.id);
        } catch (e) {
          logger.error('Reminder send failed', { reminderId: r.id, error: (e as Error).message });
        }
      }
    } catch (e) {
      logger.error('Reminder scheduler error', { error: (e as Error).message });
    }
  });
}
