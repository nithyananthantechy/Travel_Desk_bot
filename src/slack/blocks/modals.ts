import { getFormBlocksByType } from './travelForm';
import type { TravelType } from '../../config';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Block = any;

export function travelTypeModal(channelId?: string): any {
  return {
    type: 'modal',
    callback_id: 'travel_type_modal',
    private_metadata: JSON.stringify({ channelId: channelId ?? null }),
    title: { type: 'plain_text', text: 'New Travel Request' },
    submit: { type: 'plain_text', text: 'Continue' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'section',
        text: { type: 'mrkdwn', text: 'Select the type of travel to request.' },
      },
      {
        type: 'input',
        block_id: 'travel_type_block',
        label: { type: 'plain_text', text: 'Travel type' },
        element: {
          type: 'static_select',
          action_id: 'travel_type',
          placeholder: { type: 'plain_text', text: 'Select type' },
          options: [
            { text: { type: 'plain_text', text: 'Flight' }, value: 'flight' },
            { text: { type: 'plain_text', text: 'Train' }, value: 'train' },
            { text: { type: 'plain_text', text: 'Bus' }, value: 'bus' },
            { text: { type: 'plain_text', text: 'Cab' }, value: 'cab' },
            { text: { type: 'plain_text', text: 'Hotel' }, value: 'hotel' },
          ],
        },
      },
    ],
  };
}

export function travelRequestFormModal(travelType: TravelType, isVip: boolean, channelId?: string): any {
  const blocks = getFormBlocksByType(travelType);
  const priorityBlock: Block = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: isVip ? '*Priority:* VIP/CEO (no manager approval required)' : '*Priority:* Normal (requires manager approval)',
    },
  };

  const formBlocks = [priorityBlock, ...blocks];
  return {
    type: 'modal',
    callback_id: 'travel_request_form_modal',
    private_metadata: JSON.stringify({ travelType, isVip, channelId: channelId ?? null }),
    title: { type: 'plain_text', text: 'Travel Request Details' },
    submit: { type: 'plain_text', text: 'Submit Request' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: formBlocks,
  };
}

export function rejectReasonModal(requestId: string): any {
  return {
    type: 'modal',
    callback_id: 'reject_reason_modal',
    private_metadata: requestId,
    title: { type: 'plain_text', text: 'Reject Request' },
    submit: { type: 'plain_text', text: 'Reject' },
    close: { type: 'plain_text', text: 'Cancel' },
    blocks: [
      {
        type: 'input',
        block_id: 'rejection_reason_block',
        label: { type: 'plain_text', text: 'Reason for rejection' },
        optional: true,
        element: {
          type: 'plain_text_input',
          action_id: 'rejection_reason',
          placeholder: { type: 'plain_text', text: 'Optional reason' },
          multiline: true,
        },
      },
    ],
  };
}
