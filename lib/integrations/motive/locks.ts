import { getPublicIntegration } from '@/lib/integrations/store';
import { parseMotiveSyncSettings, type MotiveSyncSettings } from '@/lib/integrations/sync-settings';

export type MotiveFeedLocks = {
    connected: boolean;
    vehicles: boolean;
    drivers: boolean;
    locations: boolean;
    ifta: boolean;
    fuel: boolean;
    hos: boolean;
    dvir: boolean;
    faults: boolean;
};

const OPEN: MotiveFeedLocks = {
    connected: false,
    vehicles: false,
    drivers: false,
    locations: false,
    ifta: false,
    fuel: false,
    hos: false,
    dvir: false,
    faults: false,
};

export function locksFromConnection(status: string | null | undefined, settings: MotiveSyncSettings | null | undefined): MotiveFeedLocks {
    const connected = status === 'connected' || status === 'needs_reauth';
    if (!connected || !settings) {
        return OPEN;
    }
    return {
        connected: true,
        vehicles: settings.vehicles,
        drivers: settings.drivers,
        locations: settings.locations,
        ifta: settings.ifta,
        fuel: settings.fuel,
        hos: settings.hos,
        dvir: settings.dvir,
        faults: settings.faults,
    };
}

export async function motiveFeedLocks(tenantId: string): Promise<MotiveFeedLocks> {
    try {
        const integration = await getPublicIntegration(tenantId, 'motive');
        if (!integration) {
            return OPEN;
        }
        return locksFromConnection(integration.status, parseMotiveSyncSettings(integration.syncSettings));
    } catch {
        return OPEN;
    }
}

export function isMotiveSource(source: string | null | undefined): boolean {
    return source === 'motive';
}
