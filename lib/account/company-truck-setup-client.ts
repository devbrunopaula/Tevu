import type { TruckShareSetup } from '@/lib/onboarding/truck-share';

export type CompanyTruckSetupPayload = {
    setup: TruckShareSetup;
    companyName: string | null;
    logoUrl: string | null;
    operatingMode?: 'own_authority' | 'leased_on';
};

export type CompanySettingsPreloadState =
    | { status: 'idle' }
    | { status: 'loading' }
    | { status: 'error'; error: string }
    | { status: 'ready'; data: CompanyTruckSetupPayload };

export function shouldPreloadCompanySettings(showCompanySettings: boolean, tenantId: string | null | undefined): tenantId is string {
    return showCompanySettings && Boolean(tenantId);
}

export async function fetchCompanyTruckSetup(tenantId: string): Promise<{ ok: true; data: CompanyTruckSetupPayload } | { ok: false; error: string }> {
    const response = await fetch(`/api/onboarding/truck-setup?tenantId=${encodeURIComponent(tenantId)}`, { cache: 'no-store' });
    if (!response.ok) {
        return { ok: false, error: 'Could not load company settings.' };
    }
    const data = (await response.json()) as CompanyTruckSetupPayload;
    return { ok: true, data };
}