/** Q4 2026 IFTA special diesel tax rates in dollars per gallon, including published surcharges. */
export const IFTA_DIESEL_TAX_RATES: Record<string, number> = {
    AL: 0.31,
    AK: 0.0885,
    AZ: 0.26,
    AR: 0.285,
    CA: 0.979,
    CO: 0.335,
    CT: 0.499,
    DE: 0.22,
    DC: 0.235,
    FL: 0.4097,
    GA: 0.373,
    HI: 0.16,
    ID: 0.32,
    IL: 0.738,
    IN: 0.63,
    IA: 0.325,
    KS: 0.26,
    KY: 0.325,
    LA: 0.2,
    ME: 0.312,
    MD: 0.4745,
    MA: 0.24,
    MI: 0.524,
    MN: 0.326,
    MS: 0.24,
    MO: 0.295,
    MT: 0.2975,
    NE: 0.318,
    NV: 0.27,
    NH: 0.222,
    NJ: 0.551,
    NM: 0.21,
    NY: 0.3805,
    NC: 0.41,
    ND: 0.23,
    OH: 0.47,
    OK: 0.19,
    OR: 0,
    PA: 0.741,
    RI: 0.4,
    SC: 0.28,
    SD: 0.28,
    TN: 0.27,
    TX: 0.2,
    UT: 0.379,
    VT: 0.31,
    VA: 0.479,
    WA: 0.595,
    WV: 0.357,
    WI: 0.329,
    WY: 0.24,
    US: 0,
};

export const US_DIESEL_STATE_CODES = [
    'AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL',
    'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME',
    'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH',
    'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI',
    'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
] as const;

export const CONTIGUOUS_STATE_CODES = US_DIESEL_STATE_CODES.filter((code) => code !== 'AK' && code !== 'HI' && code !== 'DC');

/** Jurisdictions whose published diesel rate already includes a statutory surcharge. */
export const IFTA_SURCHARGE_JURISDICTIONS = ['KY', 'VA'] as const;

/** Jurisdictions that do not collect IFTA diesel tax at the pump. */
export const IFTA_TAX_PAUSED_JURISDICTIONS = ['OR'] as const;

export function iftaDieselTaxRate(stateCode: string): number {
    return IFTA_DIESEL_TAX_RATES[stateCode] ?? 0;
}

export function isIftaSurchargeJurisdiction(stateCode: string): boolean {
    return (IFTA_SURCHARGE_JURISDICTIONS as readonly string[]).includes(stateCode);
}

export function isIftaTaxPausedJurisdiction(stateCode: string): boolean {
    return (IFTA_TAX_PAUSED_JURISDICTIONS as readonly string[]).includes(stateCode);
}
