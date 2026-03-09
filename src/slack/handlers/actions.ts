import { App } from '@slack/bolt';
import { rejectReasonModal, travelTypeModal, travelRequestFormModal } from '../blocks/modals';
import { getRequestById, updateRequest } from '../../db/requests';
import { getUserBySlackId, getUserById } from '../../db/users';
import { config } from '../../config';
import { logAudit } from '../../services/auditService';
import { logger } from '../../utils/logger';
import { scheduleRemindersForRequest } from '../../services/reminderScheduleService';
import { isValidSlackId } from '../../utils/slackUtils';
import { decrypt } from '../../utils/encryption';
import type { TravelType } from '../../config';


export function registerActionHandlers(app: App): void {
  app.action('approve_request', async ({ ack, action, body, client }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    if (!requestId) return;
    const req = await getRequestById(requestId);
    if (!req || req.status !== 'submitted') return;
    const managerId = body.user.id;

    await updateRequest(requestId, {
      status: 'travel_desk_assigned',
      approved_at: new Date(),
    });
    await logAudit({
      actorSlackId: managerId,
      action: 'request_approved',
      entityType: 'travel_request',
      entityId: requestId,
    });

    // Auto-schedule all reminders for the requester now that the request is approved
    try {
      const requester = await getUserById(req.requester_id);
      if (requester) {
        await scheduleRemindersForRequest(req, requester.slack_user_id);
      }
    } catch (e) {
      logger.error('Failed to schedule reminders after approval', { error: (e as Error).message });
    }

    try {
      const requester = await getUserById(req.requester_id);
      const payload = (req.request_payload as Record<string, string>) ?? {};
      const travelType = req.travel_type ?? 'travel';
      const emoji: Record<string, string> = { flight: '✈️', train: '🚂', bus: '🚌', cab: '🚗', hotel: '🏨' };
      const icon = emoji[travelType] ?? '🧳';

      // Build human-readable travel detail lines
      const detailLines: string[] = [];
      if (payload.origin) detailLines.push(`*From:* ${payload.origin}`);
      if (payload.destination) detailLines.push(`*To:* ${payload.destination}`);
      if (payload.travel_date) detailLines.push(`*Date:* ${payload.travel_date}`);
      if (payload.return_date) detailLines.push(`*Return:* ${payload.return_date}`);
      if (payload.class) detailLines.push(`*Class:* ${payload.class}`);
      if (payload.train_number) detailLines.push(`*Train No:* ${payload.train_number}`);
      if (payload.bus_operator) detailLines.push(`*Operator:* ${payload.bus_operator}`);
      if (payload.cab_pickup_address) detailLines.push(`*Pickup:* ${payload.cab_pickup_address}`);
      if (payload.cab_drop_address) detailLines.push(`*Drop:* ${payload.cab_drop_address}`);
      if (payload.hotel_check_in) detailLines.push(`*Check-in:* ${payload.hotel_check_in}`);
      if (payload.hotel_check_out) detailLines.push(`*Check-out:* ${payload.hotel_check_out}`);
      if (payload.hotel_guests) detailLines.push(`*Guests:* ${payload.hotel_guests}`);
      if (payload.preference_notes) detailLines.push(`*Notes:* ${payload.preference_notes}`);
      const requesterSlackId = requester?.slack_user_id;
      const costStr = req.estimated_cost_cents
        ? `₹${(req.estimated_cost_cents / 100).toLocaleString('en-IN')}`
        : '—';

      const priorityIcon = req.priority === 'vip' ? '🔴' : '🟢';
      const priorityText = req.priority === 'vip' ? 'VIP' : 'Normal';

      // Send rich booking card to #travel_desk_team (internal team channel) or fallback to #travel_desk
      const bookingChannel = isValidSlackId(config.channels.travelDeskTeam)
        ? config.channels.travelDeskTeam
        : isValidSlackId(config.channels.travelDesk)
          ? config.channels.travelDesk
          : null;

      if (bookingChannel) {
        try {
          await client.chat.postMessage({
            channel: bookingChannel,
            text: `${icon} New booking to process: ${req.request_number}`,
            blocks: [
              {
                type: 'header',
                text: {
                  type: 'plain_text',
                  text: `${icon} New Booking — ${req.request_number}`,
                },
              },
              {
                type: 'section',
                fields: [
                  { type: 'mrkdwn', text: `*Type:* ${req.travel_type?.toUpperCase()}` },
                  { type: 'mrkdwn', text: `*Priority:* ${priorityIcon} ${priorityText}` },
                  { type: 'mrkdwn', text: `*Traveller:* <@${requesterSlackId}>` },
                  { type: 'mrkdwn', text: `*Est. Cost:* ${costStr}` },
                  { type: 'mrkdwn', text: `*Approved by:* <@${managerId}>` },
                ],
              },
              { type: 'divider' },
              {
                type: 'section',
                text: {
                  type: 'mrkdwn',
                  text: `*📋 Travel Details:*\n${detailLines.map(l => `  >${l}`).join('\n')}`,
                },
              },
              {
                type: 'actions',
                block_id: 'travel_desk_actions',
                elements: [
                  {
                    type: 'button',
                    text: { type: 'plain_text', text: '📋 Confirm Booking & Enter PNR' },
                    style: 'primary',
                    action_id: 'confirm_booking',
                    value: req.id,
                  },
                  ...(req.travel_type === 'flight' ? [{
                    type: 'button',
                    text: { type: 'plain_text', text: '🤖 Start Web Check-in' },
                    action_id: 'start_web_checkin',
                    value: req.id,
                  }] as const : []),
                  ...(config.features.transportBookingPoC && ['bus', 'train'].includes(req.travel_type ?? '') ? [{
                    type: 'button',
                    text: { type: 'plain_text', text: '🔍 Search Live Options' },
                    action_id: 'search_transport_options',
                    value: req.id,
                  }] as const : []),
                ],
              },

              {
                type: 'context',
                elements: [
                  {
                    type: 'mrkdwn',
                    text: `💡 How-to: Book the ticket on the portal, then click the button above, enter the PNR, and mark as booked.`,
                  },
                ],
              },
            ],
          });
        } catch (e) {
          logger.warn('Failed to send booking card to travel desk channel', { channel: bookingChannel, error: (e as Error).message });
        }
      }

      // Notify requester in their channel or DM
      const requesterNotifyChannel = isValidSlackId(req.slack_channel_id)
        ? req.slack_channel_id!
        : (requesterSlackId ?? body.user.id);

      try {
        await client.chat.postMessage({
          channel: requesterNotifyChannel,
          text: `<@${managerId}> approved your travel request *${req.request_number}*! ✅ The Travel Desk will handle booking shortly. Reminders have been scheduled.`,
        });
      } catch (e) {
        logger.warn('Failed to notify requester of approval', { channel: requesterNotifyChannel, error: (e as Error).message });
      }
    } catch (e) {
      logger.error('Failed to send approval notifications or booking card', { error: (e as Error).message });
    }
  });

  // Travel Desk clicks "Confirm Booking" → opens a PNR entry modal
  app.action('confirm_booking', async ({ ack, action, body, client }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    if (!requestId) return;
    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (!triggerId) return;
    const req = await getRequestById(requestId);
    if (!req) return;
    const payload = (req.request_payload as Record<string, string>) ?? {};
    const travelType = req.travel_type ?? 'travel';
    const destInfo = [payload.destination, payload.travel_date].filter(Boolean).join(' · ');

    // Smart labels based on travel type
    const refLabels: Record<string, { label: string; placeholder: string }> = {
      flight: { label: 'PNR / Booking Reference', placeholder: 'e.g. ABC123 (from airline website)' },
      train: { label: 'PNR Number', placeholder: 'e.g. 4801234567 (from IRCTC)' },
      bus: { label: 'Booking Reference / Ticket Number', placeholder: 'e.g. BK123456 (from RedBus / operator)' },
      cab: { label: 'Booking ID / Cab Reference', placeholder: 'e.g. OLA123 or Uber booking ID' },
      hotel: { label: 'Confirmation / Reservation ID', placeholder: 'e.g. HTL-789012 (from hotel or portal)' },
    };
    const ref = refLabels[travelType] ?? { label: 'Booking Reference', placeholder: 'Enter booking reference number' };

    await client.views.open({
      trigger_id: triggerId,
      view: {
        type: 'modal',
        callback_id: 'booking_confirmation_modal',
        private_metadata: requestId,
        title: { type: 'plain_text', text: 'Confirm Booking' },
        submit: { type: 'plain_text', text: '✅ Mark as Booked' },
        close: { type: 'plain_text', text: 'Cancel' },
        blocks: [
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Request:* ${req.request_number}\n*Type:* ${travelType.toUpperCase()}${destInfo ? `\n*Details:* ${destInfo}` : ''}`,
            },
          },
          { type: 'divider' },
          {
            type: 'input',
            block_id: 'pnr_block',
            label: { type: 'plain_text', text: ref.label },
            element: {
              type: 'plain_text_input',
              action_id: 'pnr_input',
              placeholder: { type: 'plain_text', text: ref.placeholder },
            },
          },
          {
            type: 'input',
            block_id: 'booking_notes_block',
            label: { type: 'plain_text', text: 'Notes for Traveller (optional)' },
            optional: true,
            element: {
              type: 'plain_text_input',
              action_id: 'booking_notes_input',
              multiline: true,
              placeholder: { type: 'plain_text', text: 'Seat number, coach, gate, special instructions...' },
            },
          },
        ],
      },
    });
  });

  app.action('start_web_checkin', async ({ ack, action, client, body }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    if (!requestId) return;

    try {
      const dbReq = await getRequestById(requestId);
      if (!dbReq || !dbReq.pnr_encrypted) {
        const channelId = body.channel?.id;
        if (channelId) {
          await client.chat.postMessage({
            channel: channelId,
            text: `⚠️ Cannot start web check-in for TR-${dbReq?.request_number || requestId} because the PNR has not been entered yet. Please click "Confirm Booking & Enter PNR" first.`,
          });
        }
        return;
      }

      const pnr = decrypt(dbReq.pnr_encrypted);

      // Get traveler info - defaulting to the requester
      const requester = await getUserById(dbReq.requester_id);
      let lastName = 'Traveler';
      if (requester?.display_name) {
        const parts = requester.display_name.trim().split(' ');
        lastName = parts[parts.length - 1]; // Use last word as Last Name
      }

      // Determine airline from payload or default to 'indigo'
      const payload = (dbReq.request_payload as Record<string, any>) ?? {};
      const airline = payload.airline_name?.toLowerCase() || 'indigo';

      const res = await fetch('http://localhost:8000/checkin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId,
          pnr,
          last_name: lastName,
          airline
        })
      });

      if (!res.ok) {
        throw new Error(`Python service returned ${res.status}`);
      }

      const channelId = body.channel?.id;
      if (channelId) {
        await client.chat.postMessage({
          channel: channelId,
          text: `🤖 Web check-in automation started for TR-${dbReq.request_number} (PNR: ${pnr}). The traveler will be notified.`,
        });
      }

    } catch (e) {
      logger.error('Failed to start web checkin', { error: (e as Error).message });
    }
  });

  app.action('enter_checkin_otp', async ({ ack, action, body, client }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (!requestId || !triggerId) return;

    await client.views.open({
      trigger_id: triggerId,
      view: {
        type: 'modal',
        callback_id: 'submit_checkin_otp_modal',
        private_metadata: requestId,
        title: { type: 'plain_text', text: 'Enter Airline OTP' },
        submit: { type: 'plain_text', text: 'Submit OTP' },
        close: { type: 'plain_text', text: 'Cancel' },
        blocks: [
          {
            type: 'input',
            block_id: 'otp_block',
            label: { type: 'plain_text', text: 'Airline OTP' },
            element: {
              type: 'plain_text_input',
              action_id: 'otp_input',
              placeholder: { type: 'plain_text', text: 'e.g. 123456' },
            },
          },
        ],
      },
    });
  });

  app.action('search_transport_options', async ({ ack, action, client, body }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    if (!requestId) return;

    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (!triggerId) return;

    try {
      const dbReq = await getRequestById(requestId);
      if (!dbReq) return;

      const payload = (dbReq.request_payload as Record<string, string>) ?? {};
      const origin = payload.origin || 'DEL';
      const destination = payload.destination || 'BOM';
      const date = payload.travel_date || '2026-03-01';

      const res = await fetch(`http://localhost:8001/search?type=${dbReq.travel_type}&origin=${origin}&destination=${destination}&date=${date}`);
      if (!res.ok) {
        throw new Error(`Python transport service returned ${res.status}`);
      }

      const data = (await res.json()) as any;
      const options = data.options || [];

      if (options.length === 0) {
        await client.views.open({
          trigger_id: triggerId,
          view: {
            type: 'modal',
            title: { type: 'plain_text', text: 'Live Options' },
            blocks: [
              { type: 'section', text: { type: 'mrkdwn', text: 'No live options found for this route.' } }
            ]
          }
        });
        return;
      }

      await logAudit({
        action: 'transport_search_initiated',
        actorSlackId: body.user.id,
        entityType: 'travel_request',
        entityId: requestId,
        details: { count: options.length }
      });

      const blocks: any[] = [
        {
          type: 'header',
          text: { type: 'plain_text', text: `Transport Options for TR-${dbReq.request_number}` },
        },
        {
          type: 'context',
          elements: [{ type: 'mrkdwn', text: `From ${origin} to ${destination} on ${date}` }]
        },
        { type: 'divider' }
      ];

      for (const opt of options) {
        blocks.push({
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${opt.operator}* (${opt.service_no})\n💵 ₹${opt.price_inr} • ⏰ ${opt.departure} - ${opt.arrival} \n💺 Class: ${opt.seat_class} (Available: ${opt.available_seats})`,
          },
          accessory: {
            type: 'button',
            text: { type: 'plain_text', text: 'Select' },
            value: JSON.stringify({ reqId: requestId, optId: opt.id, provider: opt.operator, p: opt.price_inr }),
            action_id: 'select_transport_option',
            style: 'primary',
          }
        });
        blocks.push({ type: 'divider' });
      }

      await client.views.open({
        trigger_id: triggerId,
        view: {
          type: 'modal',
          callback_id: 'transport_options_modal',
          private_metadata: requestId,
          title: { type: 'plain_text', text: 'Live Options' },
          close: { type: 'plain_text', text: 'Close' },
          blocks
        }
      });

    } catch (e) {
      logger.error('Failed to search transport', { error: (e as Error).message });
    }
  });

  app.action('select_transport_option', async ({ ack, action, body, client }) => {
    await ack();
    const actionVal = (action as { value?: string }).value;
    if (!actionVal) return;

    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (!triggerId) return;

    try {
      const parsed = JSON.parse(actionVal);
      const requestId = parsed.reqId;

      const dbReq = await getRequestById(requestId);
      if (!dbReq) return;

      await logAudit({
        action: 'transport_option_selected',
        actorSlackId: body.user.id,
        entityType: 'travel_request',
        entityId: requestId,
        details: { option: parsed }
      });

      // Show the standard offline-booking PNR capture modal but scoped to this assisted booking
      await client.views.push({
        trigger_id: triggerId,
        view: {
          type: 'modal',
          callback_id: 'booking_confirmation_modal',
          private_metadata: requestId,
          title: { type: 'plain_text', text: 'Assisted Booking' },
          submit: { type: 'plain_text', text: '✅ Mark as Booked' },
          close: { type: 'plain_text', text: 'Cancel' },
          blocks: [
            {
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: `You selected *${parsed.provider}* \n(Price: ₹${parsed.p}).\n\n📌 *Assisted Booking PoC:*\nPlease complete the booking manually on the operator's website including any Captcha or OTPs.\n\nOnce completed, enter the generated PNR below to finalize.`,
              },
            },
            { type: 'divider' },
            {
              type: 'input',
              block_id: 'pnr_block',
              label: { type: 'plain_text', text: 'Ticket Number / PNR' },
              element: {
                type: 'plain_text_input',
                action_id: 'pnr_input',
                placeholder: { type: 'plain_text', text: 'e.g. TICK12345' },
              },
            },
            {
              type: 'input',
              block_id: 'booking_notes_block',
              label: { type: 'plain_text', text: 'Notes for Traveller (optional)' },
              optional: true,
              element: {
                type: 'plain_text_input',
                action_id: 'booking_notes_input',
                multiline: true,
                placeholder: { type: 'plain_text', text: 'Seat number, coach, gate, special instructions...' },
              },
            },
          ],
        },
      });

    } catch (e) {
      logger.error('Failed to select transport', { error: (e as Error).message });
    }
  });

  app.action('reject_request', async ({ ack, action, body, client }) => {
    await ack();
    const requestId = (action as { value?: string }).value;
    if (!requestId) return;
    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (triggerId) {
      await client.views.open({
        trigger_id: triggerId,
        view: rejectReasonModal(requestId),
      });
    }
  });

  app.action('emergency_escalation', async ({ ack, body, client }) => {
    await ack();
    const userId = body.user.id;
    try {
      if (isValidSlackId(config.channels.emergency)) {
        await client.chat.postMessage({
          channel: config.channels.emergency,
          text: `🆘 Emergency escalation from <@${userId}>`,
          blocks: [
            { type: 'section', text: { type: 'mrkdwn', text: `*Emergency / escalation* requested by <@${userId}>` } },
            { type: 'section', text: { type: 'mrkdwn', text: 'Travel desk and admin have been notified.' } },
          ],
        });
      }
      await client.chat.postMessage({
        channel: userId,
        text: 'Your emergency escalation has been sent to the travel desk and emergency channel.',
      });
      await logAudit({
        actorSlackId: userId,
        action: 'emergency_escalation',
        entityType: 'user',
        details: {},
      });
    } catch (e) {
      logger.error('Emergency escalation error', { error: (e as Error).message });
    }
  });

  // Quick-book button from channel NLP detection
  app.action('open_travel_form', async ({ ack, action, body, client }) => {
    await ack();
    const triggerId = (body as { trigger_id?: string }).trigger_id;
    if (!triggerId) return;

    const actionValue = (action as { value?: string }).value || '{}';
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let parsedValue: any = {};
    try {
      parsedValue = JSON.parse(actionValue);
    } catch {
      parsedValue = { type: actionValue };
    }

    const detectedType = parsedValue.type;
    const validTypes: TravelType[] = ['flight', 'train', 'bus', 'cab', 'hotel'];
    const travelType = validTypes.includes(detectedType as TravelType) ? (detectedType as TravelType) : null;
    const channelId = parsedValue.channelId ?? (body as { channel?: { id?: string } }).channel?.id;

    try {
      if (travelType) {
        const user = await getUserBySlackId(body.user.id);
        const isVip = user?.role === 'vip_ceo';
        await client.views.open({
          trigger_id: triggerId,
          view: travelRequestFormModal(travelType, isVip, channelId),
        });
      } else {
        await client.views.open({
          trigger_id: triggerId,
          view: travelTypeModal(channelId),
        });
      }
    } catch (e) {
      logger.error('open_travel_form error', { error: (e as Error).message });
    }
  });
}
