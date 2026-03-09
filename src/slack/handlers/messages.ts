import { App } from '@slack/bolt';
import { faqAssistant, travelSuggestion, explainPolicy } from '../../services/ollamaService';
import type { TravelType } from '../../config';

// Detect travel type intent from natural language
function detectTravelType(text: string): TravelType | null {
  const t = text.toLowerCase();
  if (t.includes('flight') || t.includes('fly') || t.includes('plane') || t.includes('air')) return 'flight';
  if (t.includes('train') || t.includes('rail') || t.includes('irctc')) return 'train';
  if (t.includes('bus') || t.includes('coach')) return 'bus';
  if (t.includes('cab') || t.includes('taxi') || t.includes('car') || t.includes('pickup') || t.includes('drop')) return 'cab';
  if (t.includes('hotel') || t.includes('stay') || t.includes('accommodation') || t.includes('room') || t.includes('check-in')) return 'hotel';
  return null;
}

// Detect general travel booking intent
function hasTravelIntent(text: string): boolean {
  const t = text.toLowerCase();
  return (
    t.includes('travel') ||
    t.includes('book') ||
    t.includes('trip') ||
    t.includes('journey') ||
    t.includes('i need') ||
    t.includes('i want') ||
    t.includes('can you') ||
    t.includes('please') ||
    detectTravelType(t) !== null
  );
}

const TRAVEL_TYPE_LABELS: Record<TravelType, string> = {
  flight: '✈️ Flight',
  train: '🚂 Train',
  bus: '🚌 Bus',
  cab: '🚗 Cab',
  hotel: '🏨 Hotel',
};

export function registerMessageHandlers(app: App): void {
  app.message(async ({ message, say, client }) => {
    const msg = message as { text?: string; user?: string; bot_id?: string; channel?: string; channel_type?: string };
    if (msg.bot_id || !msg.user) return;
    const text = msg.text?.trim();
    if (!text) return;

    // Determine if this is a DM or a channel message
    let isDm = msg.channel_type === 'im';
    if (!isDm) {
      try {
        const conv = await client.conversations.info({ channel: msg.channel! });
        isDm = (conv.channel as { is_im?: boolean })?.is_im === true;
      } catch {
        // ignore
      }
    }

    if (isDm) {
      // In DMs: full AI assistant responses
      const lower = text.toLowerCase();
      let reply: string;
      if (lower.includes('policy') || lower.includes('allow') || lower.includes('limit')) {
        reply = await explainPolicy(text);
      } else if (lower.includes('suggest') || lower.includes('recommend') || lower.includes('best')) {
        reply = await travelSuggestion(text);
      } else {
        reply = await faqAssistant(text);
      }
      const msgTs = message as { thread_ts?: string; ts?: string };
      await say({ text: reply, thread_ts: msgTs.thread_ts ?? msgTs.ts });
      return;
    }

    // In channels: detect travel booking intent and reply with a quick-book button
    if (!hasTravelIntent(text)) {
      // Provide conversational fallback for greetings
      const lowerText = text.toLowerCase();
      const greetings = ['hi', 'hello', 'hey', 'help', 'morning', 'afternoon'];
      const isGreeting = greetings.some(g => lowerText.includes(g) || lowerText === g);

      if (isGreeting) {
        await client.chat.postMessage({
          channel: msg.channel!,
          text: `Hi <@${msg.user}>! 👋 I'm your Smart Travel Desk Assistant.\nIf you need to book a trip, just tell me what you need (e.g., "I need a flight to Mumbai" or "Book a cab"), or use the \`/travel\` command!`,
        });
      }
      return;
    }

    const detectedType = detectTravelType(text);
    const typeLabel = detectedType ? TRAVEL_TYPE_LABELS[detectedType] : null;

    const introText = detectedType
      ? `Hey <@${msg.user}>! 👋 Looks like you need *${typeLabel}* travel. Click below to open the booking form:`
      : `Hey <@${msg.user}>! 👋 Looks like you need to book travel. Use the button below to get started:`;

    const buttonValue = JSON.stringify({ type: detectedType ?? 'any', channelId: msg.channel });

    await client.chat.postMessage({
      channel: msg.channel!,
      text: introText,
      blocks: [
        {
          type: 'section',
          text: { type: 'mrkdwn', text: introText },
        },
        {
          type: 'actions',
          block_id: 'quick_travel_book',
          elements: [
            {
              type: 'button',
              text: { type: 'plain_text', text: typeLabel ? `Open ${typeLabel} Form` : '🧳 Open Travel Form' },
              style: 'primary',
              action_id: 'open_travel_form',
              value: buttonValue,
            },
          ],
        },
      ],
    });
  });
}

