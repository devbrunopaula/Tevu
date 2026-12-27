export type OfficeView = 'hud' | 'bots' | 'empty';

export const OFFICE_VIEW_IMAGES: Record<OfficeView, { src: string; alt: string }> = {
    hud: {
        src: '/images/office-hq-hud-mockup.jpg',
        alt: 'Varius HQ TV preview with full HUD overlay',
    },
    bots: {
        src: '/images/office-hq-bots-seated.jpg',
        alt: 'Varius HQ with bots seated at desks and in the lounge',
    },
    empty: {
        src: '/images/office-hq-backdrop.jpg',
        alt: 'Varius HQ empty stage backdrop',
    },
};

export function resolveOfficeView(value: string | string[] | undefined): OfficeView {
    const raw = Array.isArray(value) ? value[0] : value;
    if (raw === 'empty' || raw === 'bots' || raw === 'hud') {
        return raw;
    }
    return 'hud';
}