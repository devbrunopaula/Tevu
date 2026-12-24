'use client';

import { SettlementBuilder } from '@/components/settlements/settlement-builder';
import { SettlementsShell } from '@/components/settlements/settlements-shell';
import { StatementsBoard } from '@/components/settlements/statements-board';
import type { PayPlanRecord, SettlementDriverOption, SettlementRecord } from '@/lib/settlements/types';

const DRIVERS: SettlementDriverOption[] = [
    { userId: '11111111-1111-4111-8111-111111111111', name: 'Ada Driver', role: 'driver', driverType: 'owner_operator', truckLabel: 'T-12', payPlanId: '22222222-2222-4222-8222-222222222222' },
    { userId: '33333333-3333-4333-8333-333333333333', name: 'Ben Hauler', role: 'driver', driverType: 'company_driver', truckLabel: 'T-18', payPlanId: '22222222-2222-4222-8222-222222222222' },
];

const PLANS: PayPlanRecord[] = [
    {
        id: '22222222-2222-4222-8222-222222222222',
        tenantId: '44444444-4444-4444-8444-444444444444',
        name: 'Owner Operator 80',
        planType: 'percent_of_gross',
        driverType: 'owner_operator',
        percentOfGross: 80,
        percentOfFsc: 100,
        percentOfAccessorials: 100,
        loadedCentsPerMile: null,
        emptyCentsPerMile: null,
        flatCentsPerLoad: null,
        isDefault: true,
        isActive: true,
        assignedDriverUserIds: [DRIVERS[0]!.userId],
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
    },
];

const STATEMENTS: SettlementRecord[] = [
    {
        id: '55555555-5555-4555-8555-555555555555',
        tenantId: '44444444-4444-4444-8444-444444444444',
        statementNumber: 'ST-2026-0008',
        driverUserId: DRIVERS[0]!.userId,
        driverName: 'Ada Driver',
        truckLabel: 'T-12',
        driverType: 'owner_operator',
        payPlanId: PLANS[0]!.id,
        periodStart: '2026-12-15',
        periodEnd: '2026-12-21',
        status: 'draft',
        loadsCount: 3,
        grossPayCents: 412000,
        additionsCents: 7500,
        fuelDeductionsCents: 38400,
        recurringEscrowCents: 20000,
        deductionsCents: 58400,
        netPayCents: 361100,
        paymentMethod: null,
        paymentReference: null,
        approvedAt: null,
        paidAt: null,
        createdAt: '2026-12-21T12:00:00.000Z',
        updatedAt: '2026-12-21T12:00:00.000Z',
        items: [],
    },
    {
        id: '66666666-6666-4666-8666-666666666666',
        tenantId: '44444444-4444-4444-8444-444444444444',
        statementNumber: 'ST-2026-0007',
        driverUserId: DRIVERS[1]!.userId,
        driverName: 'Ben Hauler',
        truckLabel: 'T-18',
        driverType: 'company_driver',
        payPlanId: PLANS[0]!.id,
        periodStart: '2026-12-08',
        periodEnd: '2026-12-14',
        status: 'approved',
        loadsCount: 2,
        grossPayCents: 188000,
        additionsCents: 0,
        fuelDeductionsCents: 22100,
        recurringEscrowCents: 15000,
        deductionsCents: 37100,
        netPayCents: 150900,
        paymentMethod: null,
        paymentReference: null,
        approvedAt: '2026-12-15T12:00:00.000Z',
        paidAt: null,
        createdAt: '2026-12-14T12:00:00.000Z',
        updatedAt: '2026-12-15T12:00:00.000Z',
        items: [],
    },
    {
        id: '77777777-7777-4777-8777-777777777777',
        tenantId: '44444444-4444-4444-8444-444444444444',
        statementNumber: 'ST-2026-0006',
        driverUserId: DRIVERS[0]!.userId,
        driverName: 'Ada Driver',
        truckLabel: 'T-12',
        driverType: 'owner_operator',
        payPlanId: PLANS[0]!.id,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-07',
        status: 'paid',
        loadsCount: 4,
        grossPayCents: 501000,
        additionsCents: 12000,
        fuelDeductionsCents: 40200,
        recurringEscrowCents: 20000,
        deductionsCents: 60200,
        netPayCents: 452800,
        paymentMethod: 'ACH',
        paymentReference: 'PAY-1006',
        approvedAt: '2026-12-08T12:00:00.000Z',
        paidAt: '2026-12-09T12:00:00.000Z',
        createdAt: '2026-12-07T12:00:00.000Z',
        updatedAt: '2026-12-09T12:00:00.000Z',
        items: [],
    },
];

export function SettlementsVisualPreview({ screen }: { screen: 'statements' | 'new' }) {
    return (
        <SettlementsShell role="tenant_owner">
            {screen === 'statements' ? (
                <StatementsBoard settlements={STATEMENTS} error={null} hasCarrier />
            ) : (
                <SettlementBuilder drivers={DRIVERS} plans={PLANS} />
            )}
        </SettlementsShell>
    );
}
