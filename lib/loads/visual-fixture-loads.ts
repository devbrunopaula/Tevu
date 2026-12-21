import type { DispatchLoad } from '@/lib/loads/dispatch';

/** Stable ids for Playwright / visual tests (column-width localStorage only). */
export const LOADS_VISUAL_FIXTURE_USER_ID = '11111111-1111-4111-8111-111111111101';
export const LOADS_VISUAL_FIXTURE_TENANT_ID = '22222222-2222-4222-8222-222222222202';

function visualLoad(patch: Partial<DispatchLoad> & Pick<DispatchLoad, 'id'>): DispatchLoad {
    return {
        loadNumber: patch.loadNumber ?? patch.id,
        status: 'booked',
        agentCode: 'KCH',
        driverName: 'Jordan Lee',
        dispatchStatus: 'confirmed',
        originCity: 'Frost Harbor',
        originState: 'MN',
        destinationCity: 'Lakeview Vale',
        destinationState: 'NV',
        pickupDate: '2026-12-12',
        deliveryDate: '2026-12-16',
        pickupAt: null,
        deliveryAt: '2026-12-16T08:00:00',
        pickedUpAt: null,
        deliveredAt: null,
        loadedMiles: 640,
        linehaulCents: 185000,
        fscCents: 12000,
        accessorialsCents: null,
        bcoSharePercent: null,
        bcoGrossCents: 197000,
        rpm: 3.08,
        brokerOrAgent: null,
        referenceNumber: null,
        poNumber: null,
        truckNumber: 'T-14',
        trailerNumber: null,
        customerName: null,
        stopCount: 2,
        stops: [],
        hasPod: false,
        rateConfirmationId: null,
        documents: [],
        createdAt: '2026-12-10T12:00:00',
        updatedAt: null,
        ...patch,
    };
}

/** Sample rows for Playwright loads screenshots (includes long city+state routes). */
export const LOADS_VISUAL_FIXTURE_LOADS: DispatchLoad[] = [
    visualLoad({
        id: 'visual-orlando-charlotte',
        loadNumber: 'LD-4108',
        status: 'in_route',
        originCity: 'Orlando',
        originState: 'FL',
        destinationCity: 'Charlotte',
        destinationState: 'NC',
        pickupDate: '2026-12-14',
        deliveryDate: '2026-12-18',
        driverName: 'Morgan Reyes',
    }),
    visualLoad({
        id: 'visual-tampa-savannah',
        loadNumber: 'LD-4112',
        status: 'picked_up',
        originCity: 'Tampa',
        originState: 'FL',
        destinationCity: 'Savannah',
        destinationState: 'GA',
        pickupDate: '2026-12-15',
        deliveryDate: '2026-12-19',
        driverName: 'Avery Kim',
    }),
    visualLoad({
        id: 'visual-austin-dallas',
        loadNumber: 'LD-4099',
        status: 'delivered',
        originCity: 'Austin',
        originState: 'TX',
        destinationCity: 'Dallas',
        destinationState: 'TX',
        deliveryDate: '2026-12-11',
        hasPod: true,
    }),
];