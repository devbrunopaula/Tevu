export type DieselPriceSource = 'oilpriceapi' | 'eia_fallback';

export type StateDieselPriceRow = {
    stateCode: string;
    pumpPrice: number;
    iftaTaxRate: number;
    netAfterIfta: number;
    change7d: number | null;
    source: DieselPriceSource;
    asOfDate: string;
    syncedAt: string;
};

export type DieselPriceSnapshot = {
    asOfDate: string;
    syncedAt: string;
    source: DieselPriceSource;
    national: StateDieselPriceRow;
    nationalWeekChange: number | null;
    states: StateDieselPriceRow[];
};
