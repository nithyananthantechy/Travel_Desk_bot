# Smart Travel Desk & Personal Travel Assistant (Slack Bot)

Enterprise-grade Slack bot for corporate travel (Flight, Train, Bus, Cab, Hotel) with manager approval, Travel Desk booking, VIP/CEO bypass, and a Personal Travel Assistant (reminders, AI FAQ).

## Features

- **Travel request flow**: Employee → Manager approval → Travel Desk booking → Ticket upload → User notification
- **VIP/CEO flow**: Direct to Travel Desk (no approval), priority SLA (15 min), auto notifications
- **Block Kit forms**: No free typing; structured inputs for all travel types
- **SLA & escalation**: Configurable SLA (30 min normal, 15 min VIP), automatic escalation
- **Policy checks**: Cost limits (economy/business/hotel), validated before submit
- **Ticket upload**: PDF/image upload and storage; PNR encryption at rest
- **Reminders**: Web check-in, boarding pass, airport arrival, terminal/gate, weather, cab, hotel, train/bus
- **Ollama AI**: Policy explanation, travel suggestions, FAQ (no web check-in or CAPTCHA bypass)
- **Security**: Encrypted PNR, audit log, role-based access; CEO/VIP details restricted to Travel Desk + Admin

## Tech Stack

- **Slack**: Node.js – Slack Bolt (Express receiver)
- **API**: Express (mounted on Bolt receiver)
- **DB**: PostgreSQL
- **Process**: PM2 on Ubuntu
- **Scheduler**: node-cron for reminders and SLA escalation
- **AI**: Ollama (local LLM)

## Setup

### 1. PostgreSQL

Create database and run schema:

```bash
createdb travel_desk
psql -d travel_desk -f db/schema.sql
```

### 2. Environment

Copy `.env.example` to `.env` and set:

- `SLACK_BOT_TOKEN`, `SLACK_SIGNING_SECRET` (and optionally `SLACK_APP_TOKEN` for Socket Mode)
- `DB_*` for PostgreSQL
- `ENCRYPTION_KEY` (32 chars) for PNR encryption
- `TRAVEL_DESK_CHANNEL_ID`, `EMERGENCY_CHANNEL_ID`, `ADMIN_CHANNEL_ID`
- `OLLAMA_BASE_URL`, `OLLAMA_MODEL` (e.g. `llama3`)
- `SLA_NORMAL_MINUTES`, `SLA_VIP_MINUTES`
- Policy limits: `POLICY_ECONOMY_LIMIT`, `POLICY_BUSINESS_LIMIT`, `POLICY_HOTEL_DAILY_LIMIT`, `POLICY_HOTEL_VIP_DAILY_LIMIT`

### 3. Slack App

In [Slack API](https://api.slack.com/apps):

- **OAuth & Permissions** – Bot scopes: `chat:write`, `commands`, `im:history`, `im:read`, `im:write`, `users:read`, `channels:read`, `groups:read`, `mpim:read`, `app_mentions:read`, `files:write`, `chat:write.public`, `conversations.info`
- **Interactivity & Shortcuts** – Enable, set Request URL to `https://your-domain/slack/events`
- **Slash Commands** – Add `/travel` (optional; shortcut is primary)
- **Event Subscriptions** – Subscribe to `message.im` if using DM for AI
- Create a **Global shortcut** with callback ID `new_travel_request` (or use the Block Kit builder and set action_id)

### 4. Install and run

```bash
npm install
npm run build
npm start
# Or with PM2:
pm2 start ecosystem.config.cjs
```

Create `logs/` and `uploads/` if they don’t exist.

### 5. Roles

- **Employee**: Default; requests go to manager.
- **Manager**: Set in DB: `UPDATE users SET role = 'manager' WHERE slack_user_id = 'U...';`
- **Travel Desk**: `role = 'travel_desk'`
- **VIP/CEO**: `role = 'vip_ceo'` (no approval, priority SLA)
- **Admin**: `role = 'admin'`

Manager can be set per user: `UPDATE users SET manager_slack_id = 'U_MANAGER_ID' WHERE slack_user_id = 'U_EMPLOYEE_ID';`

## API (Express on same server)

- `GET /health` – Health check
- `POST /api/travel-requests/:requestId/ticket` – Upload ticket (multipart `ticket`); header `x-slack-user-id` or body `user_id`
- `POST /api/travel-requests/:requestId/pnr` – Save PNR (body `{ "pnr": "..." }`); encrypted at rest

## Reminders (cron)

Scheduled when a ticket is uploaded, based on travel type and dates:

- **Flight**: Web check-in, boarding pass, airport arrival, terminal/gate, weather
- **Train**: Chart prepared, departure
- **Bus**: Boarding
- **Cab**: Pickup
- **Hotel**: Check-in

## Non-goals

- No automated login to airline websites
- No CAPTCHA/OTP bypass; AI does not perform check-in

## License

ISC
