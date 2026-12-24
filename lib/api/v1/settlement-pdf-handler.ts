import { finishPdfResponse, loadSettlementForPdfActor, resolveSettlementPdfAuth } from '@/lib/settlements/pdf-access';
import { buildSettlementPdfForRecord } from '@/lib/settlements/pdf-data';
import type { SettlementsApiStore } from '@/lib/api/v1/settlements-store';
import type { ApiV1Store } from '@/lib/api/v1/store';

function pdfHeaders(statementNumber: string, inline: boolean): Headers {
    const disposition = inline ? 'inline' : 'attachment';
    const safeNumber = statementNumber.replace(/[^\w.-]+/g, '_');
    return new Headers({
        'content-type': 'application/pdf',
        'cache-control': 'private, no-store',
        'content-disposition': `${disposition}; filename="settlement-${safeNumber}.pdf"`,
    });
}

export type SettlementPdfRender = (supabase: import('@supabase/supabase-js').SupabaseClient, settlement: import('@/lib/settlements/types').SettlementRecord) => Promise<Uint8Array>;

export async function handleGetSettlementPdf(
    request: Request,
    authStore: ApiV1Store,
    settlementsStore: SettlementsApiStore,
    settlementId: string,
    now = new Date(),
    renderPdf: SettlementPdfRender = buildSettlementPdfForRecord,
): Promise<Response> {
    const auth = await resolveSettlementPdfAuth(request, authStore, now);
    if (auth instanceof Response) {
        return auth;
    }

    const settlement = await loadSettlementForPdfActor(auth, settlementsStore, settlementId);
    if (settlement instanceof Response) {
        return finishPdfResponse(request, authStore, auth, settlement, now);
    }

    const bytes = await renderPdf(auth.supabase, settlement);
    const inline = new URL(request.url).searchParams.get('inline') === '1';
    const response = new Response(Buffer.from(bytes), { status: 200, headers: pdfHeaders(settlement.statementNumber, inline) });
    return finishPdfResponse(request, authStore, auth, response, now);
}