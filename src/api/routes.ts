import type { Router, Request } from 'express';
import multer from 'multer';
import path from 'path';
import { config } from '../config';
import { createTicketUpload } from '../db/tickets';
import { getRequestById, updateRequest } from '../db/requests';
import { getUserById } from '../db/users';
import { encrypt } from '../utils/encryption';
import { logAudit } from '../services/auditService';
import { scheduleRemindersForRequest } from '../services/reminderScheduleService';
import { logger } from '../utils/logger';

const storage = multer.diskStorage({
  destination: (_req: Request, _file: Express.Multer.File, cb: (error: Error | null, destination: string) => void) => {
    cb(null, path.resolve(config.uploadPath));
  },
  filename: (_req: Request, file: Express.Multer.File, cb: (error: Error | null, filename: string) => void) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + (path.extname(file.originalname) || '.pdf'));
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req: Request, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
    const allowed = /\.(pdf|png|jpe?g)$/i.test(file.originalname);
    if (allowed) cb(null, true);
    else cb(new Error('Only PDF and images allowed'));
  },
});

export function registerApiRoutes(router: Router): void {
  router.post('/api/travel-requests/:requestId/ticket', upload.single('ticket'), async (req: Request & { file?: Express.Multer.File }, res) => {
    try {
      const requestId = Array.isArray(req.params.requestId) ? req.params.requestId[0] : req.params.requestId;
      const slackUserId = (req.headers['x-slack-user-id'] as string) || req.body?.user_id;
      if (!slackUserId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file uploaded' });
        return;
      }
      const request = await getRequestById(requestId);
      if (!request) {
        res.status(404).json({ error: 'Request not found' });
        return;
      }
      await createTicketUpload({
        travelRequestId: requestId,
        fileName: file.originalname,
        filePath: file.path,
        fileSizeBytes: file.size,
        uploadedBySlackId: slackUserId,
      });
      await updateRequest(requestId, { ticket_uploaded_at: new Date(), status: 'ticket_uploaded' });
      await logAudit({
        actorSlackId: slackUserId,
        action: 'ticket_uploaded',
        entityType: 'travel_request',
        entityId: requestId,
        details: { file_name: file.originalname },
      });
      const requester = await getUserById(request.requester_id);
      if (requester) {
        await scheduleRemindersForRequest(request, requester.slack_user_id);
      }
      res.json({ ok: true, message: 'Ticket uploaded' });
    } catch (e) {
      logger.error('Ticket upload error', { error: (e as Error).message });
      res.status(500).json({ error: 'Upload failed' });
    }
  });

  router.post('/api/travel-requests/:requestId/pnr', async (req, res) => {
    try {
      const requestId = Array.isArray(req.params.requestId) ? req.params.requestId[0] : req.params.requestId;
      const { pnr } = req.body as { pnr?: string };
      const slackUserId = (req.headers['x-slack-user-id'] as string) || req.body?.user_id;
      if (!slackUserId) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      if (!pnr) {
        res.status(400).json({ error: 'PNR required' });
        return;
      }
      const request = await getRequestById(requestId);
      if (!request) {
        res.status(404).json({ error: 'Request not found' });
        return;
      }
      const encrypted = encrypt(pnr);
      await updateRequest(requestId, { pnr_encrypted: encrypted, status: 'booked', booked_at: new Date() });
      await logAudit({
        actorSlackId: slackUserId,
        action: 'pnr_saved',
        entityType: 'travel_request',
        entityId: requestId,
      });
      res.json({ ok: true });
    } catch (e) {
      logger.error('PNR save error', { error: (e as Error).message });
      res.status(500).json({ error: 'Failed to save PNR' });
    }
  });

  // Webhook from Python Playwright Worker
  router.post('/api/web-checkin/webhook', async (req: Request, res) => {
    try {
      const { request_id, status, message, screenshot } = req.body;
      if (!request_id || !status) {
        res.status(400).json({ error: 'Missing required fields' });
        return;
      }

      const dbReq = await getRequestById(request_id);
      if (!dbReq || !dbReq.requester_id) {
        res.status(404).json({ error: 'Request not found' });
        return;
      }

      const requester = await getUserById(dbReq.requester_id);
      if (!requester?.slack_user_id) {
        res.status(404).json({ error: 'Requester slack ID not found' });
        return;
      }

      const slackUserId = requester.slack_user_id;
      const { App } = await import('@slack/bolt');
      const slackApp = new App({
        token: config.slack.botToken,
        socketMode: true,
        appToken: config.slack.appToken,
      });

      if (status === 'awaiting_otp') {
        const blocks: any[] = [
          {
            type: 'section',
            text: { type: 'mrkdwn', text: `🔐 *OTP Required for Web Check-in (TR-${dbReq.request_number})*\n\n${message}` },
          },
          {
            type: 'actions',
            elements: [
              {
                type: 'button',
                text: { type: 'plain_text', text: 'Enter OTP' },
                style: 'primary',
                action_id: 'enter_checkin_otp',
                value: request_id,
              },
            ],
          },
        ];

        // Include screenshot if provided
        if (screenshot) {
          // Playwright returns base64 string
          // We can't actually embed raw base64 easily in standard Slack blocks natively without uploading, 
          // but we will send the alert.
        }

        await slackApp.client.chat.postMessage({
          channel: slackUserId,
          text: `🔐 *OTP Required for TR-${dbReq.request_number}*\n${message}`,
          blocks,
        });

      } else if (status === 'success') {
        let text = `✅ *Web Check-in Successful!* (TR-${dbReq.request_number})\n\n${message}`;
        const { boarding_pass_url, boarding_pass_data } = req.body;

        if (boarding_pass_url) {
          text += `\n\n📄 *Boarding Pass Link:* ${boarding_pass_url}`;
        }

        await slackApp.client.chat.postMessage({
          channel: slackUserId,
          text,
        });

        if (boarding_pass_data) {
          try {
            const buffer = Buffer.from(boarding_pass_data, 'base64');
            await slackApp.client.files.uploadV2({
              channel_id: slackUserId,
              file: buffer,
              filename: `BoardingPass_TR-${dbReq.request_number}.pdf`,
              initial_comment: `Here is your boarding pass for TR-${dbReq.request_number} 🛫`,
            });
          } catch (uploadError) {
            logger.error('Failed to upload boarding pass to Slack', { error: (uploadError as Error).message });
          }
        }
      } else if (status === 'failed' || status === 'captcha_detected') {
        await slackApp.client.chat.postMessage({
          channel: slackUserId,
          text: `⚠️ *Web Check-in Required Assistance* (TR-${dbReq.request_number})\n\n${message}\n\nPlease check your email for the manual link or contact Travel Desk.`,
        });

        // Notify Travel Desk if CAPTCHA matched
        if (status === 'captcha_detected') {
          const deskChannel = config.channels.travelDeskTeam || config.channels.travelDesk;
          if (deskChannel) {
            await slackApp.client.chat.postMessage({
              channel: deskChannel,
              text: `⚠️ *Manual Check-in Required for TR-${dbReq.request_number}* - Automation hit a CAPTCHA.`,
            });
          }
        }
      } else {
        await slackApp.client.chat.postMessage({
          channel: slackUserId,
          text: `ℹ️ *Web Check-in Update* (TR-${dbReq.request_number})\n${message}`,
        });
      }

      res.status(200).json({ ok: true });
    } catch (e) {
      logger.error('Error handling web-checkin webhook', { error: (e as Error).message });
      res.status(500).json({ error: 'Internal server error' });
    }
  });
}

