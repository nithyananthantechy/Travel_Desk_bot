import { config } from '../config';
import { logger } from '../utils/logger';
import type { TravelRequest, User } from '../types';

interface FreshserviceTicketPayload {
    description: string;
    subject: string;
    email: string;
    priority: number;
    status: number;
    custom_fields: Record<string, string>;
}

export class FreshserviceClient {
    private domain: string;
    private apiKey: string;
    private headers: Record<string, string>;

    constructor() {
        this.domain = config.freshservice.domain;
        this.apiKey = config.freshservice.apiKey;

        const authString = Buffer.from(`${this.apiKey}:X`).toString('base64');

        this.headers = {
            'Authorization': `Basic ${authString}`,
            'Content-Type': 'application/json',
        };
    }

    private async fetchWithRetry(url: string, options: RequestInit, retries = 3): Promise<any> {
        if (!config.features.freshserviceSync) {
            logger.info(`[Freshservice] Sync is disabled. Skipping fetch to ${url}`);
            return null;
        }

        for (let i = 0; i < retries; i++) {
            try {
                const response = await fetch(url, options);
                if (response.status === 429) {
                    const retryAfter = parseInt(response.headers.get('Retry-After') || '5', 10);
                    logger.warn(`[Freshservice] Rate limited. Retrying after ${retryAfter}s`);
                    await new Promise((res) => setTimeout(res, retryAfter * 1000));
                    continue;
                }

                if (!response.ok) {
                    const body = await response.text();
                    throw new Error(`Freshservice API error ${response.status}: ${body}`);
                }

                return await response.json();
            } catch (error) {
                if (i === retries - 1) throw error;
            }
        }
    }

    async createTicket(req: TravelRequest, user: User): Promise<string | null> {
        if (!config.features.freshserviceSync) return null;

        const priorityMap = {
            'normal': 2, // Medium
            'vip': 3 // High
        };

        const payload: FreshserviceTicketPayload = {
            subject: `Travel Request - ${req.request_number} (${req.travel_type})`,
            description: `New travel request originated from Slack.\n\nPriority: ${req.priority}\nUser: ${user.display_name} (${user.email})\nMode: ${req.travel_type}`,
            email: user.email || 'unknown@example.com',
            priority: priorityMap[req.priority] || 1,
            status: 2, // Open
            custom_fields: {
                'cf_travel_request_id': req.id,
                'cf_travel_type': req.travel_type
            }
        };

        try {
            logger.info(`[Freshservice] Creating ticket for TR-${req.request_number}`);
            const data = await this.fetchWithRetry(`https://${this.domain}/api/v2/tickets`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify(payload)
            });

            return data?.ticket?.id ? data.ticket.id.toString() : null;
        } catch (e) {
            logger.error(`[Freshservice] Failed to create ticket: ${(e as Error).message}`);
            return null;
        }
    }

    async addPrivateNote(ticketId: string, noteBody: string, isPrivate: boolean = true): Promise<boolean> {
        try {
            logger.info(`[Freshservice] Adding ${isPrivate ? 'private' : 'public'} note to ticket ${ticketId}`);
            await this.fetchWithRetry(`https://${this.domain}/api/v2/tickets/${ticketId}/notes`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    body: noteBody,
                    private: isPrivate
                })
            });
            return true;
        } catch (e) {
            logger.error(`[Freshservice] Failed to add note: ${(e as Error).message}`);
            return false;
        }
    }

    async updateTicketStatus(ticketId: string, status: number): Promise<boolean> {
        try {
            logger.info(`[Freshservice] Updating ticket ${ticketId} to status ${status}`);
            await this.fetchWithRetry(`https://${this.domain}/api/v2/tickets/${ticketId}`, {
                method: 'PUT',
                headers: this.headers,
                body: JSON.stringify({ status })
            });
            return true;
        } catch (e) {
            logger.error(`[Freshservice] Failed to update ticket status: ${(e as Error).message}`);
            return false;
        }
    }
}

export const freshservice = new FreshserviceClient();
