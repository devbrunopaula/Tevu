export type TruckCandidate = {
    id: string;
    motiveVehicleId: string | null;
    vin: string | null;
    unitNumber: string;
    status: string;
};

export type DriverCandidate = {
    userId: string;
    email: string;
    phone: string;
    username: string;
};

export type MatchDecision<T> =
    | { kind: 'match'; value: T; matchedBy: string }
    | { kind: 'create' }
    | { kind: 'review'; reason: 'ambiguous' | 'move'; candidates: T[] }
    | { kind: 'none' };

function norm(value: string | null | undefined): string {
    return (value ?? '').trim().toLowerCase();
}

function digits(value: string | null | undefined): string {
    return (value ?? '').replace(/\D/g, '').slice(-10);
}

export function matchMotiveTruck(
    input: { motiveId: string; vin: string | null; unitNumber: string },
    units: TruckCandidate[],
): MatchDecision<TruckCandidate> {
    const active = units.filter((unit) => unit.status !== 'inactive');
    const byId = active.filter((unit) => unit.motiveVehicleId === input.motiveId);
    if (byId.length === 1) {
        return { kind: 'match', value: byId[0]!, matchedBy: 'motive_id' };
    }
    if (byId.length > 1) {
        return { kind: 'review', reason: 'ambiguous', candidates: byId };
    }
    const vin = norm(input.vin);
    if (vin) {
        const byVin = active.filter((unit) => norm(unit.vin) === vin);
        if (byVin.length > 1) {
            return { kind: 'review', reason: 'ambiguous', candidates: byVin };
        }
        if (byVin.length === 1) {
            const unit = byVin[0]!;
            if (unit.motiveVehicleId && unit.motiveVehicleId !== input.motiveId) {
                return { kind: 'review', reason: 'move', candidates: [unit] };
            }
            return { kind: 'match', value: unit, matchedBy: 'vin' };
        }
    }
    const unitNumber = norm(input.unitNumber);
    const byUnit = active.filter((unit) => norm(unit.unitNumber) === unitNumber);
    if (byUnit.length > 1) {
        return { kind: 'review', reason: 'ambiguous', candidates: byUnit };
    }
    if (byUnit.length === 1) {
        const unit = byUnit[0]!;
        if (unit.motiveVehicleId && unit.motiveVehicleId !== input.motiveId) {
            return { kind: 'review', reason: 'move', candidates: [unit] };
        }
        return { kind: 'match', value: unit, matchedBy: 'unit_number' };
    }
    return { kind: 'create' };
}

export function matchMotiveDriver(
    input: { email: string | null; username: string | null; phone: string | null },
    people: DriverCandidate[],
): MatchDecision<DriverCandidate> {
    const email = norm(input.email);
    if (email) {
        const byEmail = people.filter((person) => norm(person.email) === email);
        if (byEmail.length === 1) {
            return { kind: 'match', value: byEmail[0]!, matchedBy: 'email' };
        }
        if (byEmail.length > 1) {
            return { kind: 'review', reason: 'ambiguous', candidates: byEmail };
        }
    }
    const username = norm(input.username);
    if (username) {
        const byUsername = people.filter((person) => norm(person.username) === username || norm(person.email).split('@')[0] === username);
        if (byUsername.length === 1) {
            return { kind: 'match', value: byUsername[0]!, matchedBy: 'username' };
        }
        if (byUsername.length > 1) {
            return { kind: 'review', reason: 'ambiguous', candidates: byUsername };
        }
    }
    const phone = digits(input.phone);
    if (phone.length === 10) {
        const byPhone = people.filter((person) => digits(person.phone) === phone);
        if (byPhone.length === 1) {
            return { kind: 'match', value: byPhone[0]!, matchedBy: 'phone' };
        }
        if (byPhone.length > 1) {
            return { kind: 'review', reason: 'ambiguous', candidates: byPhone };
        }
    }
    return { kind: 'none' };
}
