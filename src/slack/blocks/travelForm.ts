import type { TravelType } from '../../config';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Block = any;

const TRAVEL_TYPES: { value: TravelType; label: string }[] = [
  { value: 'flight', label: 'Flight' },
  { value: 'train', label: 'Train' },
  { value: 'bus', label: 'Bus' },
  { value: 'cab', label: 'Cab' },
  { value: 'hotel', label: 'Hotel' },
];

export function travelTypeSelector(): Block[] {
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: '*New Travel Request*\nChoose the type of travel and fill the form.',
      },
    },
    {
      type: 'section',
      text: { type: 'mrkdwn', text: 'Travel type' },
      accessory: {
        type: 'static_select',
        action_id: 'travel_type_select',
        placeholder: { type: 'plain_text', text: 'Select type' },
        options: TRAVEL_TYPES.map((t) => ({
          text: { type: 'plain_text', text: t.label },
          value: t.value,
        })),
      },
    },
  ];
}

function section(text: string): Block {
  return {
    type: 'section',
    text: { type: 'mrkdwn', text },
  };
}

function input(
  actionId: string,
  label: string,
  placeholder: string,
  optional = false
): Block {
  return {
    type: 'input',
    block_id: `${actionId}_block`,
    label: { type: 'plain_text', text: label },
    element: {
      type: 'plain_text_input',
      action_id: actionId,
      placeholder: { type: 'plain_text', text: placeholder },
    },
    optional,
  };
}

function dateInput(actionId: string, label: string): Block {
  return {
    type: 'input',
    block_id: `${actionId}_block`,
    label: { type: 'plain_text', text: label },
    element: {
      type: 'datepicker',
      action_id: actionId,
      placeholder: { type: 'plain_text', text: 'Select date' },
    },
  };
}

export function flightFormBlocks(): Block[] {
  return [
    section('*Flight details*'),
    {
      type: 'input',
      block_id: 'origin_block',
      label: { type: 'plain_text', text: 'Origin (city/airport code)' },
      element: {
        type: 'plain_text_input',
        action_id: 'origin',
        placeholder: { type: 'plain_text', text: 'e.g. BLR, Delhi' },
      },
    },
    {
      type: 'input',
      block_id: 'destination_block',
      label: { type: 'plain_text', text: 'Destination' },
      element: {
        type: 'plain_text_input',
        action_id: 'destination',
        placeholder: { type: 'plain_text', text: 'e.g. MUM, Chennai' },
      },
    },
    dateInput('travel_date', 'Travel date'),
    {
      type: 'input',
      block_id: 'return_date_block',
      label: { type: 'plain_text', text: 'Return date (optional)' },
      optional: true,
      element: {
        type: 'datepicker',
        action_id: 'return_date',
        placeholder: { type: 'plain_text', text: 'Select date' },
      },
    },
    {
      type: 'input',
      block_id: 'class_block',
      label: { type: 'plain_text', text: 'Class' },
      element: {
        type: 'static_select',
        action_id: 'class',
        placeholder: { type: 'plain_text', text: 'Select' },
        options: [
          { text: { type: 'plain_text', text: 'Economy' }, value: 'economy' },
          { text: { type: 'plain_text', text: 'Business' }, value: 'business' },
        ],
      },
    },
    input('preference_notes', 'Seat / preference notes (optional)', 'e.g. Aisle, window', true),
    input('estimated_cost', 'Estimated cost (INR)', 'e.g. 12000', true),
  ];
}

export function trainFormBlocks(): Block[] {
  return [
    section('*Train details*'),
    input('origin', 'From (station)', 'e.g. BLR', false),
    input('destination', 'To (station)', 'e.g. MUM', false),
    dateInput('travel_date', 'Travel date'),
    input('train_number', 'Train number (optional)', 'e.g. 12345', true),
    input('preference_notes', 'Coach / seat preference (optional)', 'e.g. Lower berth', true),
    input('estimated_cost', 'Estimated cost (INR)', 'e.g. 1500', true),
  ];
}

export function busFormBlocks(): Block[] {
  return [
    section('*Bus details*'),
    input('origin', 'Pickup location', 'e.g. City name', false),
    input('destination', 'Drop location', 'e.g. City name', false),
    dateInput('travel_date', 'Travel date'),
    input('bus_operator', 'Operator (optional)', 'e.g. Operator name', true),
    input('preference_notes', 'Seat preference (optional)', 'e.g. Window', true),
    input('estimated_cost', 'Estimated cost (INR)', 'e.g. 800', true),
  ];
}

export function cabFormBlocks(): Block[] {
  return [
    section('*Cab details*'),
    input('cab_pickup_address', 'Pickup address', 'Full address', false),
    input('cab_drop_address', 'Drop address', 'Full address', false),
    dateInput('travel_date', 'Travel date'),
    input('preference_notes', 'Notes (optional)', 'e.g. Flight pickup', true),
    input('estimated_cost', 'Estimated cost (INR)', 'e.g. 500', true),
  ];
}

export function hotelFormBlocks(): Block[] {
  return [
    section('*Hotel details*'),
    input('destination', 'City / location', 'e.g. Mumbai', false),
    dateInput('hotel_check_in', 'Check-in date'),
    dateInput('hotel_check_out', 'Check-out date'),
    {
      type: 'input',
      block_id: 'hotel_guests_block',
      label: { type: 'plain_text', text: 'Number of guests' },
      element: {
        type: 'plain_text_input',
        action_id: 'hotel_guests',
        placeholder: { type: 'plain_text', text: '1' },
        initial_value: '1',
      },
    },
    input('preference_notes', 'Room preference (optional)', 'e.g. High floor, non-smoking', true),
    input('estimated_cost', 'Estimated cost (INR)', 'e.g. 6000', true),
  ];
}

export function getFormBlocksByType(travelType: TravelType): Block[] {
  switch (travelType) {
    case 'flight':
      return flightFormBlocks();
    case 'train':
      return trainFormBlocks();
    case 'bus':
      return busFormBlocks();
    case 'cab':
      return cabFormBlocks();
    case 'hotel':
      return hotelFormBlocks();
    default:
      return flightFormBlocks();
  }
}

export function requestSummaryBlocks(params: {
  requestNumber: string;
  travelType: string;
  payload: Record<string, unknown>;
  priority: string;
  status: string;
}): Block[] {
  const lines = [
    `*Request:* ${params.requestNumber}`,
    `*Type:* ${params.travelType}`,
    `*Priority:* ${params.priority}`,
    `*Status:* ${params.status}`,
    '',
    '*Details:*',
  ];
  Object.entries(params.payload).forEach(([k, v]) => {
    if (v != null && v !== '') lines.push(`• ${k}: ${String(v)}`);
  });
  return [
    {
      type: 'section',
      text: { type: 'mrkdwn', text: lines.join('\n') },
    },
  ];
}

export function approvalButtons(requestId: string): Block[] {
  return [
    {
      type: 'actions',
      block_id: 'approval_actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Approve' },
          style: 'primary',
          action_id: 'approve_request',
          value: requestId,
        },
        {
          type: 'button',
          text: { type: 'plain_text', text: 'Reject' },
          style: 'danger',
          action_id: 'reject_request',
          value: requestId,
        },
      ],
    },
  ];
}

export function emergencyContactButton(): Block[] {
  return [
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: 'In case of emergency during travel, notify your emergency contact and the travel desk.',
      },
    },
    {
      type: 'actions',
      block_id: 'emergency_actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: '🆘 Emergency / Escalation' },
          style: 'danger',
          action_id: 'emergency_escalation',
        },
      ],
    },
  ];
}
