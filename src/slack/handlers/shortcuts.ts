import { App } from '@slack/bolt';
import { travelTypeModal } from '../blocks/modals';
import { getOrCreateUser } from '../../db/users';

export function registerShortcuts(app: App): void {
  app.shortcut('new_travel_request', async ({ shortcut, ack, client }) => {
    await ack();
    const userId = shortcut.user.id;
    const teamId = shortcut.team?.id ?? '';
    // Open modal and upsert user in parallel — trigger_id expires in ~3 seconds
    await Promise.all([
      getOrCreateUser({
        slackUserId: userId,
        slackTeamId: teamId,
        displayName: (shortcut.user as { name?: string }).name,
      }),
      client.views.open({
        trigger_id: shortcut.trigger_id,
        view: travelTypeModal(),
      }),
    ]);
  });

  // Slash command: /travel
  app.command('/travel', async ({ command, ack, client }) => {
    await ack();
    const triggerId = command.trigger_id;
    if (triggerId) {
      // Open modal and upsert user in parallel — trigger_id expires in ~3 seconds
      await Promise.all([
        getOrCreateUser({
          slackUserId: command.user_id,
          slackTeamId: command.team_id,
        }),
        client.views.open({
          trigger_id: triggerId,
          view: travelTypeModal(command.channel_id),
        }),
      ]);
    } else {
      await client.chat.postEphemeral({
        channel: command.channel_id,
        user: command.user_id,
        text: 'Use the *Shortcuts* (⚡ lightning bolt) menu and choose "New Travel Request" to open the form.',
      });
    }
  });
}
