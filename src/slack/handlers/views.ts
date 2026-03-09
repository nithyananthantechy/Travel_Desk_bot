import { App } from '@slack/bolt';
import { travelRequestFormModal, rejectReasonModal } from '../blocks/modals';
import { createRequest, getRequestById, updateRequest } from '../../db/requests';
import { getOrCreateUser, getUserBySlackId, getUserById } from '../../db/users';
import { getSlaDueDate } from '../../services/slaService';
import { checkCostPolicy } from '../../services/policyService';
import { logAudit } from '../../services/auditService';
import { encrypt } from '../../utils/encryption';
import { isValidSlackId } from '../../utils/slackUtils';
import type { RequestPayload } from '../../types';
import type { TravelType } from '../../config';
import { config } from '../../config';
import { logger } from '../../utils/logger';
import { freshservice } from '../../services/freshservice';

type SlackViewElement = {
  value?: string;
  selected_date?: string;
  selected_option?: { value: string };
};

type SlackViewState = {
  state?: {
    values?: Record<string, Record<string, SlackViewElement>>;
  };
};

function extractPayloadFromView(
  view: SlackViewState,
  travelType: TravelType
): RequestPayload {
  const values = view.state?.values ?? {};
  const payload: RequestPayload = {};
  const get = (blockId: string, actionId: string): string | undefined => {
    const block = values[blockId];
    if (!block) return undefined;
    const el = block[actionId];
    if (!el) return undefined;
    return el.value ?? el.selected_date ?? el.selected_option?.value;
  };
  const getOpt = (blockId: string, actionId: string) => get(blockId, actionId) || undefined;

  switch (travelType) {
    case 'flight':
      payload.origin = getOpt('origin_block', 'origin');
      payload.destination = getOpt('destination_block', 'destination');
      payload.travel_date = getOpt('travel_date_block', 'travel_date');
      payload.return_date = getOpt('return_date_block', 'return_date');
      payload.class = getOpt('class_block', 'class') || 'economy';
      payload.preference_notes = getOpt('preference_notes_block', 'preference_notes');
      payload.estimated_cost = getOpt('estimated_cost_block', 'estimated_cost');
      break;
    case 'train':
      payload.origin = getOpt('origin_block', 'origin');
      payload.destination = getOpt('destination_block', 'destination');
      payload.travel_date = getOpt('travel_date_block', 'travel_date');
      payload.train_number = getOpt('train_number_block', 'train_number');
      payload.preference_notes = getOpt('preference_notes_block', 'preference_notes');
      payload.estimated_cost = getOpt('estimated_cost_block', 'estimated_cost');
      break;
    case 'bus':
      payload.origin = getOpt('origin_block', 'origin');
      payload.destination = getOpt('destination_block', 'destination');
      payload.travel_date = getOpt('travel_date_block', 'travel_date');
      payload.bus_operator = getOpt('bus_operator_block', 'bus_operator');
      payload.preference_notes = getOpt('preference_notes_block', 'preference_notes');
      payload.estimated_cost = getOpt('estimated_cost_block', 'estimated_cost');
      break;
    case 'cab':
      payload.cab_pickup_address = getOpt('cab_pickup_address_block', 'cab_pickup_address');
      payload.cab_drop_address = getOpt('cab_drop_address_block', 'cab_drop_address');
      payload.travel_date = getOpt('travel_date_block', 'travel_date');
      payload.preference_notes = getOpt('preference_notes_block', 'preference_notes');
      payload.estimated_cost = getOpt('estimated_cost_block', 'estimated_cost');
      break;
    case 'hotel':
      payload.destination = getOpt('destination_block', 'destination');
      payload.hotel_check_in = getOpt('hotel_check_in_block', 'hotel_check_in');
      payload.hotel_check_out = getOpt('hotel_check_out_block', 'hotel_check_out');
      const guests = getOpt('hotel_guests_block', 'hotel_guests');
      payload.hotel_guests = guests ? parseInt(guests, 10) || 1 : 1;
      payload.preference_notes = getOpt('preference_notes_block', 'preference_notes');
      payload.estimated_cost = getOpt('estimated_cost_block', 'estimated_cost');
      break;
  }
  return payload;
}

function parseEstimatedCost(payload: RequestPayload): number | null {
  const raw = payload.estimated_cost;
  if (raw == null || raw === '') return null;
  const n = parseInt(String(raw).replace(/[^0-9]/g, ''), 10);
  return isNaN(n) ? null : n * 100; // INR to paise
}

export function registerViewHandlers(app: App): void {
  // Step 1: User selected travel type -> open form modal
  app.view('travel_type_modal', async ({ ack, body, client, view }) => {
    const travelType = view.state?.values?.travel_type_block?.travel_type?.selected_option?.value as TravelType;
    if (!travelType) {
      await ack({ response_action: 'errors', errors: { travel_type_block: 'Please select a travel type.' } });
      return;
    }
    // Parse channelId from private metadata
    const metadata = view.private_metadata ? JSON.parse(view.private_metadata) : {};
    const channelId = metadata.channelId as string | null;

    const user = await getUserBySlackId(body.user.id);
    const isVip = user?.role === 'vip_ceo';

    // Push the next view using response_action directly in the ack
    await ack({
      response_action: 'push',
      view: travelRequestFormModal(travelType, isVip, channelId ?? undefined),
    });
  });

  // Step 2: User submitted form -> create request
  app.view('travel_request_form_modal', async ({ ack, body, client, view }) => {
    const metadata = view.private_metadata ? JSON.parse(view.private_metadata) : {};
    const travelType = (metadata.travelType ?? 'flight') as TravelType;
    const isVip = !!metadata.isVip;
    // channelId: the Slack channel where the booking was initiated (e.g. #travel_desk)
    const sourceChannelId = (metadata.channelId as string | null) ?? null;
    const payload = extractPayloadFromView(view as SlackViewState, travelType);

    const estimatedCostCents = parseEstimatedCost(payload);
    const policyCheck = await checkCostPolicy(travelType, payload, estimatedCostCents ?? 0, isVip);
    if (!policyCheck.allowed) {
      await ack({
        response_action: 'errors',
        errors: { estimated_cost_block: policyCheck.message ?? 'Cost exceeds policy limit.' },
      });
      return;
    }

    await ack();
    const user = await getOrCreateUser({
      slackUserId: body.user.id,
      slackTeamId: body.user.team_id ?? '',
      displayName: body.user.name,
    });

    const slaDueAt = await getSlaDueDate(isVip ? 'vip' : 'normal');
    // For non-VIPs, route the approval to the globally configured manager
    const managerSlackId = isVip ? null : (config.channels.manager || null);

    // Use source channel for notifications (falls back to user DM)
    const notifyChannelId = sourceChannelId ?? body.user.id;

    const request = await createRequest({
      requesterId: user.id,
      travelType,
      priority: isVip ? 'vip' : 'normal',
      requestPayload: payload,
      estimatedCostCents,
      managerSlackId,
      slackChannelId: notifyChannelId,
      slaDueAt,
    });

    let freshserviceId: string | null = null;
    try {
      freshserviceId = await freshservice.createTicket(request, user);
      if (freshserviceId) {
        await updateRequest(request.id, { freshservice_ticket_id: freshserviceId });
        request.freshservice_ticket_id = freshserviceId;
      }
    } catch (e) {
      logger.error('Failed to create Freshservice ticket', { error: (e as Error).message });
    }

    await logAudit({
      actorSlackId: body.user.id,
      action: 'travel_request_created',
      entityType: 'travel_request',
      entityId: request.id,
      details: { request_number: request.request_number, travel_type: travelType, priority: isVip ? 'vip' : 'normal', freshservice_ticket_id: freshserviceId },
    });

    try {
      if (isVip) {
        // Post to source channel (or DM if no channel)
        await client.chat.postMessage({
          channel: notifyChannelId,
          text: `<@${body.user.id}> Your *VIP* travel request *${request.request_number}* has been submitted with priority (SLA ${slaDueAt.toISOString()}). Travel Desk will process it immediately.`,
        });
        if (config.channels.travelDesk && config.channels.travelDesk !== notifyChannelId) {
          await client.chat.postMessage({
            channel: config.channels.travelDesk,
            text: `*VIP* travel request *${request.request_number}* from <@${body.user.id}> – direct booking, no approval needed. Priority SLA.`,
          });
        }
      } else if (managerSlackId) {
        await client.chat.postMessage({
          channel: managerSlackId,
          text: `New travel request *${request.request_number}* from <@${body.user.id}> requires your approval.`,
          blocks: [
            { type: 'section', text: { type: 'mrkdwn', text: `*Request ${request.request_number}* (${travelType})\nFrom <@${body.user.id}>` } },
            {
              type: 'actions',
              block_id: 'approval_actions',
              elements: [
                { type: 'button', text: { type: 'plain_text', text: 'Approve' }, style: 'primary', action_id: 'approve_request', value: request.id },
                { type: 'button', text: { type: 'plain_text', text: 'Reject' }, style: 'danger', action_id: 'reject_request', value: request.id },
              ],
            },
          ],
        });
      }

      const extras = request.freshservice_ticket_id ? `\n🎫 *Freshservice Ticket:* FS-${request.freshservice_ticket_id}` : '';

      // Confirmation: post to the source channel
      await client.chat.postMessage({
        channel: notifyChannelId,
        text: `<@${body.user.id}> Travel request *${request.request_number}* submitted! ✅${isVip ? ' (VIP – processing immediately)' : ' Pending manager approval.'}${extras}`,
      });

      // If the source was a channel (not DM), also send a personal DM summary
      if (sourceChannelId && sourceChannelId !== body.user.id) {
        await client.chat.postMessage({
          channel: body.user.id,
          text: `Your travel request *${request.request_number}* has been submitted successfully.${isVip ? ' (VIP - no approval needed)' : ' Pending manager approval.'}${extras}`,
        });
      }
    } catch (e) {
      logger.error('Slack notification error', { error: (e as Error).message });
    }
  });

  // Reject reason modal submission (moved here from actions.ts to avoid duplicate handler)
  app.view('reject_reason_modal', async ({ ack, body, view, client }) => {
    const requestId = view.private_metadata;
    const reason =
      view.state?.values?.rejection_reason_block?.rejection_reason?.value ?? 'No reason provided';
    await ack();
    const req = await getRequestById(requestId);
    if (!req) return;
    await updateRequest(requestId, {
      status: 'manager_rejected',
      rejection_reason: reason,
    });
    await logAudit({
      actorSlackId: body.user.id,
      action: 'request_rejected',
      entityType: 'travel_request',
      entityId: requestId,
      details: { reason },
    });
    try {
      const requesterChannel = req.slack_channel_id;
      if (requesterChannel) {
        await client.chat.postMessage({
          channel: requesterChannel,
          text: `Your travel request *${req.request_number}* was not approved. Reason: ${reason}`,
        });
      }
    } catch (e) {
      logger.error('Slack reject notification error', { error: (e as Error).message });
    }
  });

  // Travel Desk submits PNR after manually booking the ticket
  app.view('booking_confirmation_modal', async ({ ack, body, client, view }) => {
    await ack();
    const requestId = view.private_metadata;
    if (!requestId) return;

    const pnr = view.state?.values?.pnr_block?.pnr_input?.value ?? '';
    const notes = view.state?.values?.booking_notes_block?.booking_notes_input?.value ?? '';

    const req = await getRequestById(requestId);
    if (!req) return;

    // Encrypt and store PNR, mark request as booked
    const encryptedPnr = encrypt(pnr);
    await updateRequest(requestId, {
      pnr_encrypted: encryptedPnr,
      status: 'booked',
      booked_at: new Date(),
      travel_desk_slack_id: body.user.id,
    });
    await logAudit({
      actorSlackId: body.user.id,
      action: 'ticket_booked',
      entityType: 'travel_request',
      entityId: requestId,
      details: { request_number: req.request_number },
    });

    // Notify the traveller with booking confirmation
    try {
      const requester = await getUserById(req.requester_id);
      const requesterSlackId = requester?.slack_user_id;
      const notifyChannel = isValidSlackId(req.slack_channel_id)
        ? req.slack_channel_id!
        : (requesterSlackId ?? null);

      if (notifyChannel) {
        await client.chat.postMessage({
          channel: notifyChannel,
          text: `🎉 Your travel request *${req.request_number}* has been booked! PNR: ${pnr}`,
          blocks: [
            {
              type: 'header',
              text: { type: 'plain_text', text: `🎉 Booking Confirmed — ${req.request_number}` },
            },
            {
              type: 'section',
              fields: [
                { type: 'mrkdwn', text: `*Type:* ${req.travel_type?.toUpperCase()}` },
                { type: 'mrkdwn', text: `*PNR:* \`${pnr}\`` },
              ],
            },
            ...(notes
              ? [{ type: 'section' as const, text: { type: 'mrkdwn' as const, text: `*Notes from Travel Desk:*\n${notes}` } }]
              : []),
            {
              type: 'context',
              elements: [
                { type: 'mrkdwn', text: `Booked by <@${body.user.id}> · Reminders are active ✅` },
              ],
            },
          ],
        });
      }
      // Also send a DM to the traveller if the notification was a channel
      if (requesterSlackId && notifyChannel !== requesterSlackId) {
        await client.chat.postMessage({
          channel: requesterSlackId,
          text: `🎉 Your ${req.travel_type} booking is confirmed! PNR: ${pnr}${notes ? `\n${notes}` : ''}`,
        });
      }
    } catch (e) {
      logger.error('Booking confirmation notification error', { error: (e as Error).message });
    }
  });

  app.view('submit_checkin_otp_modal', async ({ ack, view, client }) => {
    await ack();
    const requestId = view.private_metadata;
    const otp = view.state.values.otp_block.otp_input.value;

    if (!requestId || !otp) return;

    try {
      const dbReq = await getRequestById(requestId);
      if (!dbReq) return;

      const res = await fetch('http://localhost:8000/checkin/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          request_id: requestId,
          otp
        })
      });

      if (!res.ok) {
        throw new Error(`Python service returned ${res.status}`);
      }

      const requester = await getUserById(dbReq.requester_id);
      if (requester?.slack_user_id) {
        await client.chat.postMessage({
          channel: requester.slack_user_id,
          text: `🛫 OTP submitted for TR-${dbReq.request_number}. The automation is resuming...`,
        });
      }

    } catch (e) {
      logger.error('Failed to submit OTP', { error: (e as Error).message });
    }
  });

}
