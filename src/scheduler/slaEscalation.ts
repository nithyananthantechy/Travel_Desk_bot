import cron from 'node-cron';
import { App } from '@slack/bolt';
import { getOverdueSlaRequests, updateRequest } from '../db/requests';
import { config } from '../config';
import { logger } from '../utils/logger';
import { isValidSlackId } from '../utils/slackUtils';

export function startSlaEscalationScheduler(slackApp: App): void {
  cron.schedule('*/5 * * * *', async () => {
    try {
      const overdue = await getOverdueSlaRequests();
      for (const req of overdue) {
        await updateRequest(req.id, { escalated_at: new Date() });

        // Notify travel desk — each channel posted individually so one failure doesn't stop others
        if (isValidSlackId(config.channels.travelDesk)) {
          try {
            await slackApp.client.chat.postMessage({
              channel: config.channels.travelDesk,
              text: `⏱ SLA breached for request *${req.request_number}* (${req.priority}). Please prioritize.`,
            });
          } catch (e) {
            logger.warn('SLA: failed to notify travelDesk channel', { error: (e as Error).message });
          }
        }

        if (
          isValidSlackId(config.channels.travelDeskTeam) &&
          config.channels.travelDeskTeam !== config.channels.travelDesk
        ) {
          try {
            await slackApp.client.chat.postMessage({
              channel: config.channels.travelDeskTeam,
              text: `⏱ SLA breached for request *${req.request_number}* (${req.priority}). Please prioritize.`,
            });
          } catch (e) {
            logger.warn('SLA: failed to notify travelDeskTeam channel', { error: (e as Error).message });
          }
        }

        // Notify requester in the source channel — skip silently if invalid
        if (isValidSlackId(req.slack_channel_id)) {
          try {
            await slackApp.client.chat.postMessage({
              channel: req.slack_channel_id!,
              text: `Your travel request *${req.request_number}* has passed its SLA time. Travel desk has been escalated.`,
            });
          } catch (e) {
            logger.warn('SLA: failed to notify requester channel', { requestId: req.id, error: (e as Error).message });
          }
        }
      }
    } catch (e) {
      logger.error('SLA escalation scheduler error', { error: (e as Error).message });
    }
  });
}
