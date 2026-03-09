import { App } from '@slack/bolt';
import { getUserBySlackId } from '../../db/users';
import { getRequestsByUserId } from '../../db/requests';
import { logger } from '../../utils/logger';

export function registerEventHandlers(app: App): void {
    app.event('app_home_opened', async ({ event, client }) => {
        try {
            const user = await getUserBySlackId(event.user);
            let requests: any[] = [];
            if (user) {
                requests = await getRequestsByUserId(user.id);
            }

            const blocks: any[] = [
                {
                    type: 'header',
                    text: {
                        type: 'plain_text',
                        text: '✈️ Welcome to Smart Travel Desk!',
                    },
                },
                {
                    type: 'section',
                    text: {
                        type: 'mrkdwn',
                        text: 'Manage your corporate travel easily. Book flights, trains, cabs, and hotels directly from Slack.',
                    },
                },
                {
                    type: 'actions',
                    elements: [
                        {
                            type: 'button',
                            text: {
                                type: 'plain_text',
                                text: '🚀 New Travel Request',
                            },
                            style: 'primary',
                            action_id: 'open_travel_form',
                        },
                    ],
                },
                { type: 'divider' },
                {
                    type: 'header',
                    text: {
                        type: 'plain_text',
                        text: '📋 Your Recent Requests',
                    },
                }
            ];

            if (requests.length === 0) {
                blocks.push({
                    type: 'section',
                    text: { type: 'mrkdwn', text: '_You have no recent travel requests._' },
                });
            } else {
                const topRequests = requests.slice(0, 5);
                for (const req of topRequests) {
                    const typeIcon: Record<string, string> = { flight: '✈️', train: '🚂', bus: '🚌', cab: '🚗', hotel: '🏨' };
                    const icon = typeIcon[req.travel_type] || '🧳';
                    const payload = req.request_payload as any;
                    const dest = payload?.destination || payload?.city || payload?.cab_drop_address || 'Destination TBD';

                    let statusText = req.status;
                    if (statusText === 'submitted') statusText = '⏳ Pending Approval';
                    if (statusText === 'manager_approved' || statusText === 'travel_desk_assigned') statusText = '👍 Approved (In Progress)';
                    if (statusText === 'booked') statusText = '✅ Booked';
                    if (statusText === 'rejected') statusText = '❌ Rejected';

                    blocks.push({
                        type: 'section',
                        text: {
                            type: 'mrkdwn',
                            text: `*${icon} ${req.request_number}* — ${dest}\nStatus: *${statusText}* | Date: ${new Date(req.created_at).toLocaleDateString()}`,
                        },
                    });
                }
            }

            await client.views.publish({
                user_id: event.user,
                view: {
                    type: 'home',
                    blocks,
                },
            });
        } catch (e) {
            logger.error('Error publishing App Home', { error: (e as Error).message });
        }
    });
}
