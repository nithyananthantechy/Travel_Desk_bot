import dotenv from 'dotenv';

dotenv.config();

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  slack: {
    botToken: process.env.SLACK_BOT_TOKEN!,
    signingSecret: process.env.SLACK_SIGNING_SECRET!,
    appToken: process.env.SLACK_APP_TOKEN,
    port: parseInt(process.env.SLACK_PORT || '3000', 10),
  },
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || 'travel_desk',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true',
  },
  encryptionKey: process.env.ENCRYPTION_KEY || 'default-32-char-key-change-in-prod!!',
  uploadPath: process.env.UPLOAD_PATH || './uploads',
  ollama: {
    baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
    model: process.env.OLLAMA_MODEL || 'llama3',
  },
  freshservice: {
    domain: process.env.FRESHSERVICE_DOMAIN || '',
    apiKey: process.env.FRESHSERVICE_API_KEY || '',
  },
  channels: {
    travelDesk: process.env.TRAVEL_DESK_CHANNEL_ID || '',
    travelDeskTeam: process.env.TRAVEL_DESK_TEAM_CHANNEL_ID || '',
    emergency: process.env.EMERGENCY_CHANNEL_ID || '',
    admin: process.env.ADMIN_CHANNEL_ID || '',
    manager: process.env.MANAGER_SLACK_ID || '',
  },
  sla: {
    normalMinutes: parseInt(process.env.SLA_NORMAL_MINUTES || '30', 10),
    vipMinutes: parseInt(process.env.SLA_VIP_MINUTES || '15', 10),
  },
  policy: {
    economyLimitCents: parseInt(process.env.POLICY_ECONOMY_LIMIT || '15000', 10) * 100, // INR to paise
    businessLimitCents: parseInt(process.env.POLICY_BUSINESS_LIMIT || '50000', 10) * 100,
    hotelDailyLimitCents: parseInt(process.env.POLICY_HOTEL_DAILY_LIMIT || '8000', 10) * 100,
    hotelVipDailyLimitCents: parseInt(process.env.POLICY_HOTEL_VIP_DAILY_LIMIT || '20000', 10) * 100,
  },
  features: {
    transportBookingPoC: process.env.ENABLE_TRANSPORT_BOOKING_POC === 'true',
    freshserviceSync: process.env.ENABLE_FRESHSERVICE_SYNC === 'true',
  }
} as const;


export type UserRole = 'employee' | 'manager' | 'travel_desk' | 'vip_ceo' | 'admin';
export type TravelType = 'flight' | 'train' | 'bus' | 'cab' | 'hotel';
export type RequestStatus =
  | 'draft'
  | 'submitted'
  | 'manager_approved'
  | 'manager_rejected'
  | 'travel_desk_assigned'
  | 'booked'
  | 'ticket_uploaded'
  | 'completed'
  | 'cancelled';
