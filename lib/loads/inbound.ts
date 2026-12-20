import { dollarsFromCents, parseReviewedFields, parserPayload, type FieldParseResult, type ReviewedLoadFields } from '@/lib/loads/fields';
import type { ParsedRateConfirmation } from '@/lib/ratecon-parser';

export const INBOUND_RAW_TEXT_LIMIT = 200_000;

export function reviewedFieldsFromParsed(parsed: ParsedRateConfirmation): FieldParseResult {
    return parseReviewedFields({
        loadNumber: parsed.loadNumber.value ?? '',
        originCity: parsed.originCity.value ?? '',
        originState: parsed.originState.value ?? '',
        destinationCity: parsed.destinationCity.value ?? '',
        destinationState: parsed.destinationState.value ?? '',
        pickupDate: parsed.pickupDate.value ?? '',
        deliveryDate: parsed.deliveryDate.value ?? '',
        loadedMiles: parsed.loadedMiles.value == null ? '' : String(parsed.loadedMiles.value),
        linehaulDollars: dollarsFromCents(parsed.linehaulCents.value),
        fscDollars: dollarsFromCents(parsed.fscCents.value),
        accessorialsDollars: dollarsFromCents(parsed.accessorialsCents.value),
        bcoSharePercent: parsed.bcoSharePercent.value == null ? '65' : String(parsed.bcoSharePercent.value),
        brokerOrAgent: parsed.brokerOrAgent.value ?? '',
    });
}

export function timestampForDate(date: string | null, timestamp: string | null): string | null {
    if (!date || !timestamp || !timestamp.startsWith(date)) {
        return null;
    }
    return timestamp;
}

export function inboundParserPayload(
    parsed: ParsedRateConfirmation,
    submitted: ReviewedLoadFields,
    fileName: string | null,
    email: { sender: string | null; subject: string | null; messageId: string | null },
) {
    return {
        ...parserPayload(parsed, submitted, 'email_inbound', fileName),
        sender: email.sender,
        subject: email.subject,
        message_id: email.messageId,
    };
}

export function resolveAgentCode(parsed: ParsedRateConfirmation): string | null {
    const value = parsed.agentCode.value;
    if (!value || !/^[A-Za-z]{3}$/.test(value)) {
        return null;
    }
    return value.toUpperCase();
}