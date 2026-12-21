import type { InboundDocumentKind } from '@/lib/mailgun/attachments';

export type InboundDocumentClass = 'fuel_receipt' | 'rate_confirmation' | 'unknown';

export type InboundConfidence = 'high' | 'low';

export type DocumentClassification = {
    kind: InboundDocumentClass;
    confidence: InboundConfidence;
    fuelScore: number;
    rateScore: number;
};

export type InboundRoute = 'fuel_receipt' | 'rate_confirmation' | 'unsupported';

type Signal = {
    pattern: RegExp;
    weight: number;
    strong?: boolean;
};

const FUEL_HIGH_SCORE = 6;

/** Content signals only. Filename is never one of these patterns. */
const FUEL_SIGNALS: Signal[] = [
    { pattern: /\bgallons?\b/i, weight: 2, strong: true },
    { pattern: /\b\d+(?:\.\d+)?\s*gal\b/i, weight: 2, strong: true },
    { pattern: /\bpump\b/i, weight: 1 },
    { pattern: /\$?\s*\d+(?:\.\d+)?\s*\/\s*gal\b|price\s*\/\s*gal\b/i, weight: 2, strong: true },
    { pattern: /DIESEL\s*#\s*2|\bTrDsl\b|\bTRKDS\b|\bDEF\b|\bdiesel\b/i, weight: 3, strong: true },
    { pattern: /TA Truck Stop|\bPetro\b|\bPilot\b|Flying J|Love'?s/i, weight: 2 },
    { pattern: /\bCOMDATA\b|\bCOMDA\b|TCH Fleet|\bEFS\b/i, weight: 2 },
    { pattern: /Auth(?:orization|\.\s*Code|\s+Code|\s+No)\b/i, weight: 1 },
    { pattern: /\bReceipt\s*:|\bTkt\s*#/i, weight: 1 },
];

const RATE_SIGNALS: Signal[] = [
    { pattern: /\bFB\s*#|\bFB-\d|\bFreight Bill\b|\bLoad\s*#/i, weight: 3 },
    { pattern: /Rate Confirmation/i, weight: 3 },
    { pattern: /\blinehaul\b/i, weight: 2 },
    { pattern: /\bFSC\b|Fuel Surcharge/i, weight: 2 },
    { pattern: /\bpickup\b/i, weight: 1 },
    { pattern: /\bdelivery\b/i, weight: 1 },
    { pattern: /\bbroker\b/i, weight: 1 },
    { pattern: /\bcarrier\b/i, weight: 1 },
    { pattern: /\bshipper\b/i, weight: 1 },
    { pattern: /\bconsignee\b/i, weight: 1 },
];

function score(signals: Signal[], text: string): { total: number; strong: boolean } {
    let total = 0;
    let strong = false;
    for (const signal of signals) {
        if (!signal.pattern.test(text)) {
            continue;
        }
        total += signal.weight;
        if (signal.strong) {
            strong = true;
        }
    }
    return { total, strong };
}

/**
 * Classify from extracted text plus subject and sender.
 * `fileName` is part of the input so callers can pass it, and it is not scored.
 * Pilot files are often numeric (`2457029963.pdf`) and some receipts are screenshots.
 */
export function classifyInboundDocument(input: { text: string; subject?: string | null; sender?: string | null; fileName?: string | null }): DocumentClassification {
    const scoredText = [input.text, input.subject ?? '', input.sender ?? ''].join('\n');
    const fuel = score(FUEL_SIGNALS, scoredText);
    const rate = score(RATE_SIGNALS, scoredText);

    if (fuel.strong && fuel.total >= FUEL_HIGH_SCORE && fuel.total >= rate.total + 2) {
        return { kind: 'fuel_receipt', confidence: 'high', fuelScore: fuel.total, rateScore: rate.total };
    }
    if (rate.total > 0 && rate.total >= fuel.total) {
        return {
            kind: 'rate_confirmation',
            confidence: rate.total >= 5 ? 'high' : 'low',
            fuelScore: fuel.total,
            rateScore: rate.total,
        };
    }
    return { kind: 'unknown', confidence: 'low', fuelScore: fuel.total, rateScore: rate.total };
}

export function routeInboundDocument(input: { text: string; subject?: string | null; sender?: string | null; fileName?: string | null; kind: InboundDocumentKind }): {
    route: InboundRoute;
    classification: DocumentClassification;
} {
    const classification = classifyInboundDocument(input);
    if (classification.kind === 'fuel_receipt' && classification.confidence === 'high') {
        return { route: 'fuel_receipt', classification };
    }
    if (input.kind === 'pdf') {
        return { route: 'rate_confirmation', classification };
    }
    return { route: 'unsupported', classification };
}
