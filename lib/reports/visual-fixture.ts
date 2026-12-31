import { buildReportSnapshot } from '@/lib/reports/aggregate';
import { parseReportFilters } from '@/lib/reports/query';
import type { ReportSnapshot, ReportSourceBundle, ReportSourceLoad } from '@/lib/reports/types';

export const REPORTS_VISUAL_USER_ID = '11111111-1111-4111-8111-111111111101';
export const REPORTS_VISUAL_TENANT_ID = '22222222-2222-4222-8222-222222222202';

function load(patch: Partial<ReportSourceLoad> & Pick<ReportSourceLoad, 'id'>): ReportSourceLoad {
    return {
        tenantId: REPORTS_VISUAL_TENANT_ID,
        loadNumber: patch.loadNumber ?? patch.id,
        status: 'settled',
        agentCode: 'SAV',
        driverName: 'Alex Rivera',
        originCity: 'Savannah',
        originState: 'GA',
        destinationCity: 'Charlotte',
        destinationState: 'NC',
        pickupDate: '2026-12-21',
        deliveryDate: '2026-12-22',
        loadedMiles: 312,
        deadheadMiles: 28,
        linehaulCents: 118000,
        fscCents: 14200,
        accessorialsCents: 0,
        bcoGrossCents: 132200,
        rpm: 4.24,
        brokerOrAgent: 'Northline Foods',
        truckNumber: 'TRK-104',
        trailerNumber: 'TRL-12',
        referenceNumber: 'FB-20418',
        customerName: 'Northline Foods',
        shipperName: 'Portside Distribution',
        ...patch,
    };
}

function monthLoads(): ReportSourceLoad[] {
    const months = [
        ['01', 2140000, 1980000],
        ['02', 2280000, 2050000],
        ['03', 2410000, 2120000],
        ['04', 2360000, 2180000],
        ['05', 2520000, 2210000],
        ['06', 2480000, 2240000],
        ['07', 2610000, 2290000],
        ['08', 2550000, 2260000],
        ['09', 2490000, 2230000],
        ['10', 2430000, 2190000],
        ['11', 2380000, 2160000],
    ] as const;
    const rows: ReportSourceLoad[] = [];
    for (const [month, current, previous] of months) {
        rows.push(
            load({
                id: `y26-${month}`,
                loadNumber: `L-26${month}`,
                referenceNumber: `FB-26${month}`,
                pickupDate: `2026-${month}-14`,
                deliveryDate: `2026-${month}-15`,
                bcoGrossCents: current,
                linehaulCents: Math.round(current * 0.88),
                fscCents: Math.round(current * 0.12),
                loadedMiles: 520,
                truckNumber: month === '04' || month === '08' ? 'TRK-312' : 'TRK-104',
                customerName: month === '02' || month === '06' ? 'Atlantic Paper Co.' : 'Northline Foods',
                agentCode: month === '05' ? 'ATL' : 'SAV',
            }),
        );
        rows.push(
            load({
                id: `y25-${month}`,
                loadNumber: `L-25${month}`,
                referenceNumber: `FB-25${month}`,
                pickupDate: `2025-${month}-14`,
                deliveryDate: `2025-${month}-15`,
                bcoGrossCents: previous,
                linehaulCents: Math.round(previous * 0.88),
                fscCents: Math.round(previous * 0.12),
                loadedMiles: 500,
                truckNumber: 'TRK-208',
                customerName: 'Coastal Produce',
                agentCode: 'JAX',
            }),
        );
    }
    return rows;
}

export function reportsVisualBundle(): ReportSourceBundle {
    const loads: ReportSourceLoad[] = [
        load({ id: 'w1', loadNumber: 'L-1042', referenceNumber: 'FB-20418', pickupDate: '2026-12-21', originCity: 'Savannah', originState: 'GA', destinationCity: 'Charlotte', destinationState: 'NC', loadedMiles: 312, deadheadMiles: 20, linehaulCents: 118000, fscCents: 14200, bcoGrossCents: 132200, truckNumber: 'TRK-104', customerName: 'Northline Foods', shipperName: 'Portside Distribution' }),
        load({ id: 'w2', loadNumber: 'L-1043', referenceNumber: 'FB-20455', pickupDate: '2026-12-22', originCity: 'Charlotte', originState: 'NC', destinationCity: 'Jacksonville', destinationState: 'FL', loadedMiles: 398, deadheadMiles: 24, linehaulCents: 142000, fscCents: 17100, bcoGrossCents: 159100, truckNumber: 'TRK-104', customerName: 'Atlantic Paper Co.', shipperName: 'Georgia Cold Storage', agentCode: 'JAX' }),
        load({ id: 'w3', loadNumber: 'L-1044', referenceNumber: 'FB-20501', pickupDate: '2026-12-23', originCity: 'Jacksonville', originState: 'FL', destinationCity: 'Atlanta', destinationState: 'GA', loadedMiles: 346, deadheadMiles: 18, linehaulCents: 126000, fscCents: 15100, bcoGrossCents: 141100, truckNumber: 'TRK-208', customerName: 'Blue Ridge Building', shipperName: 'Palmetto Mills', driverName: 'Sam Cole' }),
        load({ id: 'w4', loadNumber: 'L-1045', referenceNumber: 'FB-20544', pickupDate: '2026-12-24', originCity: 'Atlanta', originState: 'GA', destinationCity: 'Columbia', destinationState: 'SC', loadedMiles: 215, deadheadMiles: 16, linehaulCents: 98000, fscCents: 11800, bcoGrossCents: 109800, truckNumber: 'TRK-208', customerName: 'Coastal Produce', shipperName: 'Sunbelt Packaging', driverName: 'Sam Cole' }),
        load({ id: 'w5', loadNumber: 'L-1046', referenceNumber: 'FB-20590', pickupDate: '2026-12-26', originCity: 'Columbia', originState: 'SC', destinationCity: 'Savannah', destinationState: 'GA', loadedMiles: 162, deadheadMiles: 14, linehaulCents: 189000, fscCents: 18681, bcoGrossCents: 207681, truckNumber: 'TRK-104', customerName: 'Summit Retail Group', shipperName: 'Portside Distribution', status: 'delivered' }),
        load({ id: 'p1', loadNumber: 'L-0901', referenceNumber: 'FB-19001', pickupDate: '2025-12-18', deliveryDate: '2025-12-19', bcoGrossCents: 98000, loadedMiles: 280, truckNumber: 'TRK-104' }),
        load({ id: 'm1', loadNumber: 'L-0801', referenceNumber: 'FB-18011', pickupDate: '2026-03-12', deliveryDate: '2026-03-13', bcoGrossCents: 188000, loadedMiles: 410, truckNumber: 'TRK-208', customerName: 'Atlantic Paper Co.' }),
        load({ id: 'm2', loadNumber: 'L-0701', referenceNumber: 'FB-17021', pickupDate: '2026-07-08', deliveryDate: '2026-07-09', bcoGrossCents: 176000, loadedMiles: 390, truckNumber: 'TRK-312', customerName: 'Northline Foods', agentCode: 'ATL' }),
        load({ id: 'm3', loadNumber: 'L-0601', referenceNumber: 'FB-16031', pickupDate: '2026-11-19', deliveryDate: '2026-11-20', bcoGrossCents: 164000, loadedMiles: 355, truckNumber: 'TRK-104', customerName: 'Blue Ridge Building' }),
        ...monthLoads(),
    ];
    return {
        tenantId: REPORTS_VISUAL_TENANT_ID,
        companyName: 'Blue Ridge Transport LLC',
        loads,
        settlements: [
            ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map((month, index) => ({
                id: `set-26-${month}`,
                tenantId: REPORTS_VISUAL_TENANT_ID,
                driverUserId: 'driver-1',
                driverName: 'Alex Rivera',
                truckLabel: 'TRK-104',
                periodStart: `2026-${month}-12`,
                periodEnd: `2026-${month}-18`,
                status: 'paid',
                grossPayCents: 380000 + index * 4000,
                additionsCents: 0,
                deductionsCents: 126000,
                netPayCents: 254000 + index * 4000,
                items: [
                    { id: `fuel-${month}`, kind: 'fuel', description: 'Fuel card purchases', amountCents: 78000, included: true },
                    { id: `trl-${month}`, kind: 'one_time_deduction', description: 'Trailer rental', amountCents: 28500, included: true },
                    { id: `ins-${month}`, kind: 'recurring', description: 'Occupational accident insurance', amountCents: 19500, included: true },
                ],
            })),
            {
                id: 'set-1',
                tenantId: REPORTS_VISUAL_TENANT_ID,
                driverUserId: 'driver-1',
                driverName: 'Alex Rivera',
                truckLabel: 'TRK-104',
                periodStart: '2026-12-21',
                periodEnd: '2026-12-27',
                status: 'paid',
                grossPayCents: 420000,
                additionsCents: 0,
                deductionsCents: 138288,
                netPayCents: 281712,
                items: [
                    { id: 'd1', kind: 'fuel', description: 'Fuel card purchases', amountCents: 91240, included: true },
                    { id: 'd2', kind: 'one_time_deduction', description: 'Trailer rental', amountCents: 28500, included: true },
                    { id: 'd3', kind: 'recurring', description: 'Occupational accident insurance', amountCents: 18548, included: true },
                ],
            },
        ],
        fuel: [
            ...['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11'].map((month) => ({
                id: `f-26-${month}`,
                tenantId: REPORTS_VISUAL_TENANT_ID,
                purchasedAt: `2026-${month}-16T14:00:00.000Z`,
                gallons: 78.4,
                totalCents: 28640,
                fuelType: 'diesel',
                vehicleExternalId: 'TRK-104',
            })),
            { id: 'f1', tenantId: REPORTS_VISUAL_TENANT_ID, purchasedAt: '2026-12-22T14:00:00.000Z', gallons: 84.2, totalCents: 31240, fuelType: 'diesel', vehicleExternalId: 'TRK-104' },
            { id: 'f2', tenantId: REPORTS_VISUAL_TENANT_ID, purchasedAt: '2026-12-24T11:00:00.000Z', gallons: 76.0, totalCents: 28110, fuelType: 'diesel', vehicleExternalId: 'TRK-208' },
        ],
        maintenance: [
            { id: 'r1', tenantId: REPORTS_VISUAL_TENANT_ID, serviceDate: '2026-12-18', category: 'repair', title: 'Brake inspection', costCents: 42000, unitLabel: 'TRK-104' },
            { id: 'r2', tenantId: REPORTS_VISUAL_TENANT_ID, serviceDate: '2026-06-18', category: 'repair', title: 'Tire replacement', costCents: 186000, unitLabel: 'TRK-208' },
            { id: 'r3', tenantId: REPORTS_VISUAL_TENANT_ID, serviceDate: '2026-09-09', category: 'pm', title: 'Quarterly PM', costCents: 94000, unitLabel: 'TRK-104' },
        ],
        costPerMile: 1.42,
        driverPayPerMile: 0.62,
        truckCostPerMile: 0.28,
    };
}

export function reportsVisualSnapshot(search: Record<string, string> = {}, now = new Date('2026-12-31T12:00:00Z')): ReportSnapshot {
    return buildReportSnapshot(reportsVisualBundle(), parseReportFilters({ year: '2026', period: 'year', ...search }, now), now);
}
