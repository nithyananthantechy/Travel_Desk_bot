/**
 * Returns true only if the value looks like a real Slack channel/user ID.
 * Placeholder strings like "C_TRAVEL_DESK_CHANNEL" or empty strings will return false.
 */
export function isValidSlackId(id: string | null | undefined): boolean {
    if (!id) return false;
    // Real Slack IDs start with C (channel), U (user), or D (DM) and are 9-12 chars
    return /^[CUDWG][A-Z0-9]{8,11}$/.test(id);
}
