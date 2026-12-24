export function settlementPdfDownloadUrl(settlementId: string, inline = false): string {
    const base = `/api/v1/settlements/${settlementId}/pdf`;
    if (!inline) {
        return base;
    }
    return `${base}?inline=1`;
}