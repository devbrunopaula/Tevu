import type { ParsedFuelLine, ParsedFuelReceipt } from '@/lib/fuel/receipt-parser';
import { parseFuelReceipt } from '@/lib/fuel/receipt-parser';
import { FUEL_RECEIPTS_BUCKET, buildFuelReceiptPath, isFuelReceiptStoragePath } from '@/lib/fuel/receipt-storage';
import type { FuelType } from '@/lib/fuel/types';
import type { InboundDocumentAttachment } from '@/lib/mailgun/attachments';
import type { InboundDocumentText } from '@/lib/mailgun/document-text';
import { notifyInboundFuelReceipt } from '@/lib/mailgun/notifications';
import type { FuelPurchaseDuplicateQuery, FuelPurchaseInsertResult, FuelPurchaseInsertRow, InboundEmailEventStatus, InboundMailgunStore } from '@/lib/mailgun/store';
import type { NotificationWriter } from '@/lib/stripe/events';
import type { SupabaseClient } from '@supabase/supabase-js';

type IngestInput = {
    store: InboundMailgunStore;
    service: SupabaseClient;
    notifications: NotificationWriter;
    tenantId: string;
    token: string;
    messageId: string | null;
    recipient: string;
    sender: string | null;
    subject: string | null;
    attachmentCount: number;
    document: InboundDocumentAttachment;
    extracted: InboundDocumentText;
    contentSha256: string;
};

function clip(value: string | null, max: number): string | null {
    if (!value) {
        return null;
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    return trimmed.slice(0, max);
}

function jurisdictionOrNull(value: string | null): string | null {
    const state = value?.trim().toUpperCase() ?? '';
    return /^[A-Z]{2}$/.test(state) ? state : null;
}

export function fuelPurchaseRow(tenantId: string, parsed: ParsedFuelReceipt, line: ParsedFuelLine, storagePath: string): FuelPurchaseInsertRow {
    return {
        tenant_id: tenantId,
        purchased_at: parsed.purchasedAt,
        gallons: line.gallons,
        total_cents: line.totalCents,
        fuel_type: line.fuelType,
        vendor: clip(parsed.vendor, 120),
        jurisdiction: jurisdictionOrNull(parsed.jurisdiction),
        vehicle_external_id: clip(parsed.vehicleExternalId, 64),
        receipt_number: clip(parsed.receiptNumber, 80),
        invoice_number: clip(parsed.invoiceNumber, 80),
        auth_code: clip(parsed.authCode, 64),
        pump_price_per_gallon: line.pumpPricePerGallon,
        carrier_discount_price_per_gallon: line.carrierDiscountPricePerGallon,
        discount_cents: line.discountCents,
        payment_method: clip(parsed.paymentMethod, 40),
        station_city: clip(parsed.stationCity, 100),
        station_address: clip(parsed.stationAddress, 200),
        receipt_storage_path: clip(storagePath, 500),
        odometer: parsed.odometer,
    };
}

function duplicateQuery(tenantId: string, parsed: ParsedFuelReceipt, fuelType: FuelType): FuelPurchaseDuplicateQuery {
    return {
        tenantId,
        fuelType,
        receiptNumber: parsed.receiptNumber,
        authCode: parsed.receiptNumber ? null : parsed.authCode,
        purchasedAt: parsed.purchasedAt,
    };
}

function parseFailureMessage(extracted: InboundDocumentText): string {
    if (extracted.ocrStatus === 'unavailable' && extracted.source !== 'pdf') {
        if (!extracted.text.trim()) {
            return 'Fuel receipt OCR is not configured.';
        }
        return 'Fuel receipt OCR is not configured. Fell back to email body text, which could not be parsed as a fuel receipt.';
    }
    if (extracted.ocrStatus === 'failed' && !extracted.text.trim()) {
        return 'Fuel receipt OCR failed.';
    }
    return 'Could not parse fuel receipt.';
}

function jsonStatus(status: InboundEmailEventStatus, extra: Record<string, unknown> = {}) {
    return Response.json({ ok: true, status, ...extra });
}

export async function ingestInboundFuelReceipt(input: IngestInput): Promise<Response> {
    const parsed = parseFuelReceipt(input.extracted.text);
    const record = async (status: InboundEmailEventStatus, errorMessage: string | null) => {
        await input.store.insertEvent({
            tenant_id: input.tenantId,
            mailgun_signature_token: input.token,
            message_id: input.messageId,
            recipient: input.recipient,
            sender: input.sender,
            subject: input.subject,
            attachment_count: input.attachmentCount,
            status,
            load_id: null,
            error_message: errorMessage,
            pdf_sha256: input.contentSha256,
        });
    };

    if (!parsed) {
        const errorMessage = parseFailureMessage(input.extracted);
        await record('failed', errorMessage);
        return jsonStatus('failed', { ocr_status: input.extracted.ocrStatus });
    }

    const pending: ParsedFuelLine[] = [];
    const duplicateIds: string[] = [];
    for (const item of parsed.lines) {
        const existingId = await input.store.findDuplicateFuelPurchase(duplicateQuery(input.tenantId, parsed, item.fuelType));
        if (existingId) {
            duplicateIds.push(existingId);
            continue;
        }
        pending.push(item);
    }

    if (pending.length === 0) {
        await record('ignored_duplicate', null);
        return jsonStatus('ignored_duplicate', { fuel_purchase_ids: duplicateIds });
    }

    const storagePath = buildFuelReceiptPath(input.tenantId, input.document.fileName);
    const uploaded = await input.service.storage.from(FUEL_RECEIPTS_BUCKET).upload(storagePath, input.document.bytes, {
        contentType: input.document.mimeType || 'application/octet-stream',
        upsert: false,
    });
    if (uploaded.error || !isFuelReceiptStoragePath(input.tenantId, storagePath)) {
        if (!uploaded.error) {
            await input.service.storage.from(FUEL_RECEIPTS_BUCKET).remove([storagePath]);
        }
        await record('failed', 'Could not store fuel receipt.');
        return jsonStatus('failed', { ocr_status: input.extracted.ocrStatus });
    }

    const inserted: string[] = [];
    try {
        for (const item of pending) {
            const result: FuelPurchaseInsertResult = await input.store.insertFuelPurchase(fuelPurchaseRow(input.tenantId, parsed, item, storagePath));
            if ('duplicate' in result) {
                continue;
            }
            inserted.push(result.id);
        }
    } catch (error) {
        if (inserted.length === 0) {
            await input.service.storage.from(FUEL_RECEIPTS_BUCKET).remove([storagePath]);
        }
        const message = error instanceof Error ? error.message : 'Could not save fuel purchase.';
        await record('failed', message.slice(0, 500));
        return jsonStatus('failed', { ocr_status: input.extracted.ocrStatus });
    }

    if (inserted.length === 0) {
        await input.service.storage.from(FUEL_RECEIPTS_BUCKET).remove([storagePath]);
        await record('ignored_duplicate', null);
        return jsonStatus('ignored_duplicate', { fuel_purchase_ids: duplicateIds });
    }

    await record('processed', null);
    await notifyInboundFuelReceipt({
        tenantId: input.tenantId,
        receiptNumber: parsed.receiptNumber,
        vendor: parsed.vendor,
        lineCount: inserted.length,
        mailgunSignatureToken: input.token,
        listMembers: (tenantId) => input.store.listNotifyMembers(tenantId),
        notifications: input.notifications,
    });

    return jsonStatus('processed', { fuel_purchase_ids: inserted, ocr_status: input.extracted.ocrStatus });
}
