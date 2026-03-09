import { App, ExpressReceiver } from '@slack/bolt';
import express, { Express, Request, Response, IRouter } from 'express';
import path from 'path';
import { config } from './config';
import { logger } from './utils/logger';
import { registerShortcuts } from './slack/handlers/shortcuts';
import { registerViewHandlers } from './slack/handlers/views';
import { registerActionHandlers } from './slack/handlers/actions';
import { registerMessageHandlers } from './slack/handlers/messages';
import { registerEventHandlers } from './slack/handlers/events';
import { registerApiRoutes } from './api/routes';
import { startReminderScheduler } from './scheduler/reminderScheduler';
import { startSlaEscalationScheduler } from './scheduler/slaEscalation';

let slackApp: App;
let expressApp: IRouter;

if (config.slack.appToken) {
  // Socket Mode
  slackApp = new App({
    token: config.slack.botToken,
    socketMode: true,
    appToken: config.slack.appToken,
  });

  const app: Express = express();
  app.use(express.json());
  expressApp = app as unknown as IRouter;
} else {
  // HTTP Mode
  const receiver = new ExpressReceiver({
    signingSecret: config.slack.signingSecret,
  });

  slackApp = new App({
    token: config.slack.botToken,
    receiver,
  });

  receiver.router.use(express.json());
  expressApp = receiver.router;
}

registerShortcuts(slackApp);
registerViewHandlers(slackApp);
registerActionHandlers(slackApp);
registerEventHandlers(slackApp);
registerMessageHandlers(slackApp);

// Common Express Middleware & Routes
expressApp.get('/health', (_req: Request, res: Response) => {
  res.status(200).send('OK');
});
expressApp.use('/uploads', express.static(path.resolve(config.uploadPath)));
registerApiRoutes(expressApp);

// Global Error Handler for Slack Bolt
slackApp.error(async (error) => {
  logger.error('Slack Bolt Error', { error });
});

async function start(): Promise<void> {
  startReminderScheduler(slackApp);
  startSlaEscalationScheduler(slackApp);

  if (config.slack.appToken) {
    // Socket Mode: Start Express separately
    const app = expressApp as Express;
    app.listen(config.slack.port, () => {
      logger.info(`Express API listening on port ${config.slack.port}`);
    });
    await slackApp.start();
    logger.info('Slack bot started in Socket Mode');
  } else {
    // HTTP Mode: Bolt starts the receiver
    await slackApp.start(config.slack.port);
    logger.info(`Slack bot and Express listening on port ${config.slack.port}`);
  }
}

start().catch((err) => {
  logger.error('Failed to start', { error: err });
  process.exit(1);
});

export { slackApp };
