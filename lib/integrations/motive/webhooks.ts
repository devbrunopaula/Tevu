export const MOTIVE_WEBHOOK_ACTIONS = [
    'vehicle_upserted',
    'user_upserted',
    'vehicle_location_updated',
    'user_duty_status_updated',
    'inspection_report_upserted',
    'fault_code_opened',
    'fault_code_closed',
    'hos_violation_upserted',
] as const;

export function motiveWebhookRegistrationUrl(input: { url: string; secret: string }): string | null {
    if (input.secret.length !== 20) {
        return null;
    }
    const params = new URLSearchParams();
    params.set('url', input.url);
    params.set('secret', input.secret);
    params.set('format', 'json');
    params.set('enabled', 'true');
    for (const action of MOTIVE_WEBHOOK_ACTIONS) {
        params.append('actions[]', action);
    }
    return `https://api.gomotive.com/v1/company_webhooks?${params.toString()}`;
}
