import OfficeTvPreview from '@/components/office/office-tv-preview';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Office preview',
};

function wantsTvMode(value: string | string[] | undefined): boolean {
    const raw = Array.isArray(value) ? value[0] : value;
    return raw === '1' || raw === 'true';
}

const OfficePage = ({ searchParams }: { searchParams: { tv?: string | string[] } }) => {
    return <OfficeTvPreview initialTvMode={wantsTvMode(searchParams.tv)} />;
};

export default OfficePage;