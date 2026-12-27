/** When columns are scaled to fill a container, use % widths so the table has no interior gap. */
export function tableColumnWidthStyle(
    pixelWidth: number,
    totalPixels: number,
    layout: 'percent' | 'pixel',
): { width: string } {
    if (layout === 'percent' && totalPixels > 0) {
        return { width: `${(pixelWidth / totalPixels) * 100}%` };
    }
    return { width: `${pixelWidth}px` };
}

export function filledTableLayoutMode(fillToContainer: boolean): 'percent' | 'pixel' {
    return fillToContainer ? 'percent' : 'pixel';
}