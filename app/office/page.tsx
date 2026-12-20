import OfficeTvPreview from '@/components/office/office-tv-preview';
import { resolveOfficeView } from '@/lib/office/view';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Office preview',
};

function wantsTvMode(value: string | string[] | undefined): boolean {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw === '1' || raw === 'true';
}

const OfficePage = ({
    searchParams,
}: {
    searchParams: { tv?: string | string[]; view?: string | string[] };
}) => {
    return (
        <OfficeTvPreview
            initialTvMode={wantsTvMode(searchParams.tv)}
            initialView={resolveOfficeView(searchParams.view)}
        />
    );
};

export default OfficePage;