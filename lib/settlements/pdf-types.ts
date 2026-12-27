import type { PayPlanRecord, SettlementRecord } from '@/lib/settlements/types';
import type { SettlementYtdTotals } from '@/lib/settlements/ytd';

export type SettlementPdfCompany = {
    name: string;
    logo:
        | { kind: 'image'; bytes: Uint8Array; mime: 'image/png' | 'image/jpeg' }
        | { kind: 'monogram'; initials: string };
    addressLine: string | null;
    cityStateZip: string | null;
    phone: string | null;
    email: string | null;
    dotNumber: string | null;
    mcNumber: string | null;
};

export type SettlementPdfDriver = {
    name: string;
    addressLine: string | null;
    cityStateZip: string | null;
    phone: string | null;
    email: string | null;
};

export type SettlementPdfLineMeta = {
    ratePlan: string;
    qtyMiles: string;
};

export type SettlementPdfInput = {
    company: SettlementPdfCompany;
    settlement: SettlementRecord;
    payPlan: PayPlanRecord | null;
    driver: SettlementPdfDriver;
    ytd: SettlementYtdTotals;
    itemYtdCents: Map<string, number>;
    lineMeta: Map<string, SettlementPdfLineMeta>;
};

export const PDF_COLORS = {
    navy: '#001C56',
    blue: '#2889FE',
    banner: '#EBF4FF',
    bar: '#DBEAFE',
    footer: '#64748B',
    white: '#FFFFFF',
    black: '#0F172A',
    muted: '#475569',
} as const;