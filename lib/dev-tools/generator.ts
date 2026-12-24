import { LOAD_STATUSES, type LoadStatus } from '@/lib/loads/dispatch';
import { DEMO_LOAD_NUMBER_PREFIX, DEMO_MARKER } from '@/lib/dev-tools/tagging';

export const DEMO_LOAD_TARGET = 55;
export const DEMO_FUEL_TARGET = 42;

const LANES: Array<{ originCity: string; originState: string; destinationCity: string; destinationState: string; miles: number }> = [
    { originCity: 'Jacksonville', originState: 'FL', destinationCity: 'Atlanta', destinationState: 'GA', miles: 346 },
    { originCity: 'Dallas', originState: 'TX', destinationCity: 'Houston', destinationState: 'TX', miles: 239 },
    { originCity: 'Nashville', originState: 'TN', destinationCity: 'Memphis', destinationState: 'TN', miles: 212 },
    { originCity: 'Charlotte', originState: 'NC', destinationCity: 'Raleigh', destinationState: 'NC', miles: 174 },
    { originCity: 'Columbus', originState: 'OH', destinationCity: 'Indianapolis', destinationState: 'IN', miles: 176 },
    { originCity: 'Chicago', originState: 'IL', destinationCity: 'Cleveland', destinationState: 'OH', miles: 345 },
    { originCity: 'Pittsburgh', originState: 'PA', destinationCity: 'Philadelphia', destinationState: 'PA', miles: 305 },
    { originCity: 'Richmond', originState: 'VA', destinationCity: 'Baltimore', destinationState: 'MD', miles: 148 },
    { originCity: 'Birmingham', originState: 'AL', destinationCity: 'Mobile', destinationState: 'AL', miles: 258 },
    { originCity: 'Greenville', originState: 'SC', destinationCity: 'Charleston', destinationState: 'SC', miles: 214 },
    { originCity: 'Louisville', originState: 'KY', destinationCity: 'Lexington', destinationState: 'KY', miles: 82 },
    { originCity: 'Kansas City', originState: 'MO', destinationCity: 'St. Louis', destinationState: 'MO', miles: 248 },
    { originCity: 'Little Rock', originState: 'AR', destinationCity: 'Tulsa', destinationState: 'OK', miles: 345 },
    { originCity: 'New Orleans', originState: 'LA', destinationCity: 'Baton Rouge', destinationState: 'LA', miles: 81 },
    { originCity: 'Savannah', originState: 'GA', destinationCity: 'Orlando', destinationState: 'FL', miles: 298 },
    { originCity: 'Tampa', originState: 'FL', destinationCity: 'Miami', destinationState: 'FL', miles: 280 },
];

const BROKERS = ['Summit Freight', 'Apex Logistics', 'Piedmont Carriers', 'Harborline Transport', 'Midwest Relay Group'] as const;
const AGENTS = ['Chris Alvarez', 'Jordan Kim', 'Morgan Ellis', 'Riley Brooks', 'Casey Nguyen'] as const;
const FUEL_STATES = ['FL', 'GA', 'TX', 'TN', 'NC', 'OH', 'IL', 'IN', 'PA', 'VA', 'AL', 'SC', 'KY', 'MO', 'AR', 'LA'] as const;
const STATUS_CYCLE: LoadStatus[] = ['booked', 'picked_up', 'in_route', 'delivered', 'settled'];

export type GeneratedDemoLoad = {
    load_number: string;
    status: LoadStatus;
    origin_city: string;
    origin_state: string;
    destination_city: string;
    destination_state: string;
    pickup_date: string;
    delivery_date: string;
    broker_or_agent: string;
    driver_name: string;
    dispatch_status: 'not_sent' | 'confirmed';
    loaded_miles: number;
    linehaul_cents: number;
    fsc_cents: number;
    accessorials_cents: number;
    bco_share_percent: number;
    hazmat: boolean;
    agent_code: string;
    picked_up_at?: string;
    delivered_at?: string;
    parsed_payload: Record<string, unknown>;
};

export type GeneratedDemoFuel = {
    purchased_at: string;
    gallons: number;
    total_cents: number;
    jurisdiction: string;
    vendor: string;
    receipt_number: string;
    pump_price_per_gallon: number;
    odometer: number;
    station_city: string;
};

export type GeneratedDemoContact = {
    full_name: string;
    company: string;
    role: string;
    contact_type: 'broker' | 'shipper' | 'vendor';
    email: string;
    phone: string;
    location: string;
};

export type GeneratedDemoCertification = {
    name: string;
    issuer: string;
    issued_on: string;
    expires_on: string;
};

function isoDate(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number): Date {
    const next = new Date(base);
    next.setDate(next.getDate() + days);
    return next;
}

export function pickDemoLoadStatus(index: number, now: Date): LoadStatus {
    const daysAgo = 90 - (index / Math.max(DEMO_LOAD_TARGET - 1, 1)) * 90;
    const anchor = addDays(now, -Math.round(daysAgo));
    if (anchor > addDays(now, -3)) {
        return STATUS_CYCLE[index % 3] ?? 'booked';
    }
    if (anchor > addDays(now, -21)) {
        return index % 5 === 0 ? 'in_route' : 'delivered';
    }
    return index % 7 === 0 ? 'settled' : STATUS_CYCLE[index % LOAD_STATUSES.length] ?? 'delivered';
}

export function buildDemoLoads(now: Date, count = DEMO_LOAD_TARGET): GeneratedDemoLoad[] {
    const rows: GeneratedDemoLoad[] = [];
    for (let index = 0; index < count; index += 1) {
        const lane = LANES[index % LANES.length]!;
        const status = pickDemoLoadStatus(index, now);
        const daysAgo = 90 - Math.round((index / Math.max(count - 1, 1)) * 90);
        const pickup = addDays(now, -daysAgo);
        const transit = 1 + (index % 4);
        const delivery = addDays(pickup, transit);
        const rpm = 2.4 + (index % 9) * 0.05;
        const linehaul = Math.round(lane.miles * rpm * 100);
        const fsc = Math.round(linehaul * 0.12);
        const accessorials = index % 6 === 0 ? 15_000 : index % 4 === 0 ? 7_500 : 0;
        const broker = BROKERS[index % BROKERS.length]!;
        const agent = AGENTS[index % AGENTS.length]!;
        const agentCodes = ['SMT', 'APX', 'PDM', 'HBR', 'MWR'];
        const row: GeneratedDemoLoad = {
            load_number: `${DEMO_LOAD_NUMBER_PREFIX}${String(index + 1).padStart(4, '0')}`,
            status,
            origin_city: lane.originCity,
            origin_state: lane.originState,
            destination_city: lane.destinationCity,
            destination_state: lane.destinationState,
            pickup_date: isoDate(pickup),
            delivery_date: isoDate(delivery),
            broker_or_agent: `${broker} — ${agent}`,
            driver_name: `${DEMO_MARKER} Alex Mercer`,
            dispatch_status: status === 'booked' ? 'not_sent' : 'confirmed',
            loaded_miles: lane.miles,
            linehaul_cents: linehaul,
            fsc_cents: fsc,
            accessorials_cents: accessorials,
            bco_share_percent: 100,
            hazmat: index % 11 === 0,
            agent_code: agentCodes[index % agentCodes.length]!,
            parsed_payload: {
                demo_seed: true,
                equipment_type: index % 2 === 0 ? 'dry_van' : 'reefer',
                sources: { broker: 'dev_tools_seeder' },
            },
        };
        if (status !== 'booked') {
            row.picked_up_at = new Date(`${row.pickup_date}T14:00:00.000Z`).toISOString();
        }
        if (status === 'delivered' || status === 'settled') {
            row.delivered_at = new Date(`${row.delivery_date}T22:00:00.000Z`).toISOString();
        }
        rows.push(row);
    }
    return rows;
}

export function buildDemoFuelPurchases(now: Date, count = DEMO_FUEL_TARGET): GeneratedDemoFuel[] {
    const rows: GeneratedDemoFuel[] = [];
    let odometer = 412_000;
    for (let index = 0; index < count; index += 1) {
        const daysAgo = 88 - Math.round((index / Math.max(count - 1, 1)) * 88);
        const purchased = addDays(now, -daysAgo);
        purchased.setHours(6 + (index % 12), 15 + (index % 40), 0, 0);
        const state = FUEL_STATES[index % FUEL_STATES.length]!;
        const gallons = 95 + (index % 7) * 8.5;
        const price = 3.65 + (index % 5) * 0.04;
        const totalCents = Math.round(gallons * price * 100);
        odometer += 280 + (index % 9) * 32;
        rows.push({
            purchased_at: purchased.toISOString(),
            gallons: Math.round(gallons * 1000) / 1000,
            total_cents: totalCents,
            jurisdiction: state,
            vendor: `${DEMO_MARKER} Pilot — ${state}`,
            receipt_number: `${DEMO_LOAD_NUMBER_PREFIX}FUEL-${String(index + 1).padStart(4, '0')}`,
            pump_price_per_gallon: Math.round(price * 10000) / 10000,
            odometer,
            station_city: `Travel Plaza ${index + 1}`,
        });
    }
    return rows;
}

export function buildDemoContacts(): GeneratedDemoContact[] {
    return [
        {
            full_name: `${DEMO_MARKER} Dana Brooks`,
            company: 'Summit Freight',
            role: 'Broker',
            contact_type: 'broker',
            email: 'dana.brooks@example-freight.test',
            phone: '(904) 555-0182',
            location: 'Jacksonville, FL',
        },
        {
            full_name: `${DEMO_MARKER} Evan Shaw`,
            company: 'Apex Logistics',
            role: 'Agent',
            contact_type: 'broker',
            email: 'evan.shaw@example-logistics.test',
            phone: '(404) 555-0144',
            location: 'Atlanta, GA',
        },
        {
            full_name: `${DEMO_MARKER} Priya Nair`,
            company: 'Piedmont Carriers',
            role: 'Capacity',
            contact_type: 'broker',
            email: 'priya.nair@example-carriers.test',
            phone: '(615) 555-0199',
            location: 'Nashville, TN',
        },
        {
            full_name: `${DEMO_MARKER} Luis Ortega`,
            company: 'Gulf Shipper LLC',
            role: 'Shipping',
            contact_type: 'shipper',
            email: 'luis.ortega@example-shipper.test',
            phone: '(713) 555-0170',
            location: 'Houston, TX',
        },
        {
            full_name: `${DEMO_MARKER} Shop Foreman`,
            company: 'Harborline Service',
            role: 'Vendor',
            contact_type: 'vendor',
            email: 'service@example-truckshop.test',
            phone: '(757) 555-0116',
            location: 'Norfolk, VA',
        },
    ];
}

export function buildDemoCertifications(now: Date): GeneratedDemoCertification[] {
    const pmDue = addDays(now, 18);
    const dotDue = addDays(now, 42);
    return [
        {
            name: `${DEMO_MARKER} PM / Oil Service`,
            issuer: 'Harborline Service',
            issued_on: isoDate(addDays(now, -120)),
            expires_on: isoDate(pmDue),
        },
        {
            name: `${DEMO_MARKER} Annual DOT Inspection`,
            issuer: 'Virginia DOT Partner',
            issued_on: isoDate(addDays(now, -330)),
            expires_on: isoDate(dotDue),
        },
    ];
}

export function demoLoadStatesInDataset(loads: readonly GeneratedDemoLoad[]): Set<string> {
    const states = new Set<string>();
    for (const load of loads) {
        states.add(load.origin_state);
        states.add(load.destination_state);
    }
    return states;
}

export function demoLoadStatusesInDataset(loads: readonly GeneratedDemoLoad[]): Set<LoadStatus> {
    return new Set(loads.map((load) => load.status));
}