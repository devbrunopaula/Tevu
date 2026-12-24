import { netAfterIfta, roundDieselPrice } from '@/lib/fuel/diesel-price-math';
import { iftaDieselTaxRate, isIftaSurchargeJurisdiction, isIftaTaxPausedJurisdiction } from '@/lib/fuel/ifta-diesel-tax-rates';
import { DEFAULT_RESERVE_PERCENT, DEFAULT_TANK_CAPACITY_GAL, DEFAULT_TRUCK_MPG } from '@/lib/ifta/smart-ifta-defaults';
import type { StateMileageRow } from '@/lib/ifta/types';

export { DEFAULT_RESERVE_PERCENT, DEFAULT_TANK_CAPACITY_GAL, DEFAULT_TRUCK_MPG };

function roundMiles(value: number): number {
    return Math.round(value * 1000) / 1000;
}

export type SmartFuelInputs = {
    mpg: number;
    tankCapacityGal: number;
    currentFuelGal: number;
    reservePercent: number;
};

export type StateFuelRow = {
    stateCode: string;
    stateName: string;
    miles: number;
    percentOfTotal: number;
    gallonsBurned: number;
    pumpPrice: number;
    iftaTaxRate: number;
    netPricePerGallon: number;
    taxPaused: boolean;
    surcharge: boolean;
};

export type FuelPurchasePlanRow = {
    stateCode: string;
    stateName: string;
    gallons: number;
    pumpPrice: number;
    netPricePerGallon: number;
    cashCost: number;
    taxPaidAtPump: number;
};

export type IftaNetSummary = {
    taxOwed: number;
    taxPaidAtPump: number;
    netCreditOrDue: number;
    status: 'credit' | 'due' | 'even';
};

export type FuelPlanComparison = {
    smart: FuelPurchasePlanRow[];
    naive: FuelPurchasePlanRow[];
    even: FuelPurchasePlanRow[];
    smartNetCost: number;
    naiveNetCost: number;
    evenNetCost: number;
    estimatedSavings: number;
};

export type SmartFuelPlan = {
    inputs: SmartFuelInputs;
    reserveGallons: number;
    totalMiles: number;
    totalGallonsBurned: number;
    states: StateFuelRow[];
    recommendedPlan: FuelPurchasePlanRow[];
    comparison: FuelPlanComparison;
    ifta: IftaNetSummary;
    remainingFuelGal: number;
    feasible: boolean;
    notes: string[];
};

export type OrderedStateLeg = {
    stateCode: string;
    stateName: string;
    miles: number;
};

function roundGal(value: number): number {
    return Math.round(value * 1000) / 1000;
}

function roundMoney(value: number): number {
    return Math.round(value * 100) / 100;
}

export function gallonsBurned(miles: number, mpg: number): number {
    if (mpg <= 0) {
        return 0;
    }
    return roundGal(miles / mpg);
}

export function effectiveNetPricePerGallon(pumpPrice: number, stateCode: string, taxRate = iftaDieselTaxRate(stateCode)): number {
    return roundDieselPrice(pumpPrice - taxRate);
}

export function reserveGallons(tankCapacityGal: number, reservePercent: number): number {
    return roundGal(Math.max(0, tankCapacityGal) * Math.max(0, reservePercent) / 100);
}

export function orderedLegsFromMileage(rows: readonly StateMileageRow[], travelOrder?: readonly string[]): OrderedStateLeg[] {
    if (travelOrder && travelOrder.length > 0) {
        const byCode = new Map(rows.map((row) => [row.stateCode, row]));
        const seen = new Set<string>();
        const legs: OrderedStateLeg[] = [];
        for (const code of travelOrder) {
            if (seen.has(code)) {
                continue;
            }
            const row = byCode.get(code);
            if (!row) {
                continue;
            }
            seen.add(code);
            legs.push({ stateCode: row.stateCode, stateName: row.stateName, miles: row.miles });
        }
        for (const row of rows) {
            if (!seen.has(row.stateCode)) {
                legs.push({ stateCode: row.stateCode, stateName: row.stateName, miles: row.miles });
            }
        }
        return legs;
    }
    return rows.map((row) => ({ stateCode: row.stateCode, stateName: row.stateName, miles: row.miles }));
}

function pumpPriceFor(stateCode: string, pumpPrices: Record<string, number>, fallback: number): number {
    const value = pumpPrices[stateCode];
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function buildStateFuelRows(
    legs: readonly OrderedStateLeg[],
    mpg: number,
    pumpPrices: Record<string, number>,
    fallbackPump = 3.899,
): StateFuelRow[] {
    const totalMiles = legs.reduce((sum, leg) => sum + leg.miles, 0);
    return legs.map((leg) => {
        const tax = iftaDieselTaxRate(leg.stateCode);
        const pump = pumpPriceFor(leg.stateCode, pumpPrices, fallbackPump);
        return {
            stateCode: leg.stateCode,
            stateName: leg.stateName,
            miles: roundMiles(leg.miles),
            percentOfTotal: totalMiles > 0 ? Math.round((leg.miles / totalMiles) * 1000) / 10 : 0,
            gallonsBurned: gallonsBurned(leg.miles, mpg),
            pumpPrice: roundDieselPrice(pump),
            iftaTaxRate: tax,
            netPricePerGallon: effectiveNetPricePerGallon(pump, leg.stateCode, tax),
            taxPaused: isIftaTaxPausedJurisdiction(leg.stateCode),
            surcharge: isIftaSurchargeJurisdiction(leg.stateCode),
        };
    });
}

function planRowsFromGallons(states: readonly StateFuelRow[], gallonsByState: Record<string, number>): FuelPurchasePlanRow[] {
    return states
        .map((state) => {
            const gallons = roundGal(gallonsByState[state.stateCode] ?? 0);
            return {
                stateCode: state.stateCode,
                stateName: state.stateName,
                gallons,
                pumpPrice: state.pumpPrice,
                netPricePerGallon: state.netPricePerGallon,
                cashCost: roundMoney(gallons * state.pumpPrice),
                taxPaidAtPump: roundMoney(gallons * state.iftaTaxRate),
            };
        })
        .filter((row) => row.gallons > 0.0005);
}

function netTripCost(states: readonly StateFuelRow[], gallonsByState: Record<string, number>): number {
    const taxOwed = states.reduce((sum, state) => sum + state.gallonsBurned * state.iftaTaxRate, 0);
    let cash = 0;
    let taxPaid = 0;
    for (const state of states) {
        const gallons = gallonsByState[state.stateCode] ?? 0;
        cash += gallons * state.pumpPrice;
        taxPaid += gallons * state.iftaTaxRate;
    }
    return roundMoney(cash - taxPaid + taxOwed);
}

function iftaSummary(states: readonly StateFuelRow[], gallonsByState: Record<string, number>): IftaNetSummary {
    const taxOwed = roundMoney(states.reduce((sum, state) => sum + state.gallonsBurned * state.iftaTaxRate, 0));
    const taxPaidAtPump = roundMoney(states.reduce((sum, state) => sum + (gallonsByState[state.stateCode] ?? 0) * state.iftaTaxRate, 0));
    const netCreditOrDue = roundMoney(taxOwed - taxPaidAtPump);
    return {
        taxOwed,
        taxPaidAtPump,
        netCreditOrDue,
        status: netCreditOrDue > 0.009 ? 'due' : netCreditOrDue < -0.009 ? 'credit' : 'even',
    };
}

function tripPurchaseNeed(currentFuel: number, totalBurn: number, reserve: number): number {
    return Math.max(0, totalBurn + reserve - currentFuel);
}

function naiveGallons(states: readonly StateFuelRow[], currentFuel: number, totalBurn: number, reserve: number): Record<string, number> {
    const need = tripPurchaseNeed(currentFuel, totalBurn, reserve);
    const gallons: Record<string, number> = {};
    if (need <= 0 || totalBurn <= 0) {
        return gallons;
    }
    for (const state of states) {
        gallons[state.stateCode] = roundGal(need * (state.gallonsBurned / totalBurn));
    }
    return gallons;
}

function evenGallons(states: readonly StateFuelRow[], currentFuel: number, totalBurn: number, reserve: number): Record<string, number> {
    const need = tripPurchaseNeed(currentFuel, totalBurn, reserve);
    const gallons: Record<string, number> = {};
    if (need <= 0 || states.length === 0) {
        return gallons;
    }
    const share = need / states.length;
    for (const state of states) {
        gallons[state.stateCode] = roundGal(share);
    }
    return gallons;
}

function milesFrom(states: readonly StateFuelRow[], startIndex: number): number {
    return states.slice(startIndex).reduce((sum, state) => sum + state.miles, 0);
}

function nextCheaperIndex(states: readonly StateFuelRow[], startIndex: number): number | null {
    const currentNet = states[startIndex]?.netPricePerGallon ?? Infinity;
    let bestIndex: number | null = null;
    let bestNet = currentNet;
    for (let index = startIndex + 1; index < states.length; index += 1) {
        if (states[index].netPricePerGallon + 0.0005 < bestNet) {
            bestNet = states[index].netPricePerGallon;
            bestIndex = index;
        }
    }
    return bestIndex;
}

function cheapestRemainingIndex(states: readonly StateFuelRow[], startIndex: number): number {
    let best = startIndex;
    for (let index = startIndex + 1; index < states.length; index += 1) {
        if (states[index].netPricePerGallon < states[best].netPricePerGallon) {
            best = index;
        }
    }
    return best;
}

export function recommendFuelPlan(states: readonly StateFuelRow[], inputs: SmartFuelInputs): {
    gallonsByState: Record<string, number>;
    remainingFuelGal: number;
    feasible: boolean;
    notes: string[];
} {
    const notes: string[] = [];
    const tank = Math.max(1, inputs.tankCapacityGal);
    const mpg = Math.max(0.1, inputs.mpg);
    const reserve = Math.min(tank, reserveGallons(tank, inputs.reservePercent));
    let fuel = Math.min(tank, Math.max(0, inputs.currentFuelGal));
    const gallonsByState: Record<string, number> = {};
    let feasible = true;

    const buy = (stateCode: string, gallons: number) => {
        const amount = roundGal(Math.max(0, Math.min(gallons, tank - fuel)));
        if (amount <= 0) {
            return;
        }
        gallonsByState[stateCode] = roundGal((gallonsByState[stateCode] ?? 0) + amount);
        fuel = roundGal(fuel + amount);
    };

    for (let index = 0; index < states.length; index += 1) {
        const state = states[index];
        const burn = state.miles / mpg;
        const remainingMiles = milesFrom(states, index);
        const finishNeed = remainingMiles / mpg + reserve;
        const cheapestIndex = cheapestRemainingIndex(states, index);
        const cheaperIndex = nextCheaperIndex(states, index);

        if (fuel + 0.001 >= finishNeed && cheapestIndex !== index) {
            // Enough fuel to finish without buying in a more expensive state.
        } else if (index === cheapestIndex) {
            const need = Math.min(tank, finishNeed);
            if (fuel < need) {
                buy(state.stateCode, need - fuel);
            }
        } else if (cheaperIndex != null) {
            const milesToCheaper = milesFrom(states, index) - milesFrom(states, cheaperIndex);
            const target = Math.min(tank, milesToCheaper / mpg + reserve);
            if (fuel < target) {
                buy(state.stateCode, target - fuel);
            }
        } else if (fuel < finishNeed) {
            buy(state.stateCode, Math.min(tank, finishNeed) - fuel);
        }

        if (fuel + 0.001 < burn + (index === states.length - 1 ? reserve : 0) && fuel < tank) {
            buy(state.stateCode, tank - fuel);
        }

        fuel = roundGal(fuel - burn);
        if (fuel + 0.05 < (index === states.length - 1 ? reserve : 0) || fuel < -0.05) {
            feasible = false;
        }
    }

    if (!feasible) {
        notes.push('The recommended plan still cannot keep the tank above the reserve buffer with the current inputs.');
    }
    if (states.some((state) => state.surcharge)) {
        notes.push('Kentucky and Virginia published rates already include their IFTA surcharges.');
    }
    if (states.some((state) => state.taxPaused)) {
        notes.push('Oregon is tax-paused for IFTA diesel; net price equals the pump price there.');
    }
    notes.push('Buy the gallons this trip needs in lower net-of-tax states so IFTA reconciliation keeps the cheaper fuel.');

    return { gallonsByState, remainingFuelGal: roundGal(Math.max(0, fuel)), feasible, notes };
}

export function buildSmartFuelPlan(input: {
    legs: readonly OrderedStateLeg[];
    pumpPrices: Record<string, number>;
    mpg?: number;
    tankCapacityGal?: number;
    currentFuelGal?: number;
    reservePercent?: number;
    fallbackPump?: number;
}): SmartFuelPlan {
    const inputs: SmartFuelInputs = {
        mpg: input.mpg ?? DEFAULT_TRUCK_MPG,
        tankCapacityGal: input.tankCapacityGal ?? DEFAULT_TANK_CAPACITY_GAL,
        currentFuelGal: input.currentFuelGal ?? 80,
        reservePercent: input.reservePercent ?? DEFAULT_RESERVE_PERCENT,
    };
    const states = buildStateFuelRows(input.legs, inputs.mpg, input.pumpPrices, input.fallbackPump);
    const totalMiles = roundMiles(states.reduce((sum, state) => sum + state.miles, 0));
    const totalGallonsBurned = roundGal(states.reduce((sum, state) => sum + state.gallonsBurned, 0));
    const recommended = recommendFuelPlan(states, inputs);
    const reserve = reserveGallons(inputs.tankCapacityGal, inputs.reservePercent);
    const naive = naiveGallons(states, inputs.currentFuelGal, totalGallonsBurned, reserve);
    const even = evenGallons(states, inputs.currentFuelGal, totalGallonsBurned, reserve);
    const smartNetCost = netTripCost(states, recommended.gallonsByState);
    const naiveNetCost = netTripCost(states, naive);
    const evenNetCost = netTripCost(states, even);
    const baseline = Math.max(naiveNetCost, evenNetCost);
    return {
        inputs,
        reserveGallons: reserveGallons(inputs.tankCapacityGal, inputs.reservePercent),
        totalMiles,
        totalGallonsBurned,
        states,
        recommendedPlan: planRowsFromGallons(states, recommended.gallonsByState),
        comparison: {
            smart: planRowsFromGallons(states, recommended.gallonsByState),
            naive: planRowsFromGallons(states, naive),
            even: planRowsFromGallons(states, even),
            smartNetCost,
            naiveNetCost,
            evenNetCost,
            estimatedSavings: roundMoney(Math.max(0, baseline - smartNetCost)),
        },
        ifta: iftaSummary(states, recommended.gallonsByState),
        remainingFuelGal: recommended.remainingFuelGal,
        feasible: recommended.feasible,
        notes: recommended.notes,
    };
}

export function parseSmartFuelInputs(body: Record<string, unknown> | null | undefined): SmartFuelInputs {
    const mpg = Number(body?.mpg);
    const tank = Number(body?.tankCapacityGal ?? body?.tank_capacity_gal);
    const current = Number(body?.currentFuelGal ?? body?.current_fuel_gal);
    const reserve = Number(body?.reservePercent ?? body?.reserve_percent);
    return {
        mpg: Number.isFinite(mpg) && mpg > 0 ? mpg : DEFAULT_TRUCK_MPG,
        tankCapacityGal: Number.isFinite(tank) && tank > 0 ? tank : DEFAULT_TANK_CAPACITY_GAL,
        currentFuelGal: Number.isFinite(current) && current >= 0 ? current : 80,
        reservePercent: Number.isFinite(reserve) && reserve >= 0 ? reserve : DEFAULT_RESERVE_PERCENT,
    };
}

export { netAfterIfta };
