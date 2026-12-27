import { MarketingHomepage } from '@/components/marketing/marketing-homepage';
import {
    TEVU_ENTITY_DESCRIPTION,
    TEVU_HOME_CANONICAL,
    TEVU_HOME_META_DESCRIPTION,
    TEVU_HOME_TITLE,
    TEVU_JSON_LD,
    TEVU_OG_IMAGE,
    TEVU_SITE_NAME,
} from '@/lib/seo/site';
import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: { absolute: TEVU_HOME_TITLE },
    description: TEVU_HOME_META_DESCRIPTION,
    alternates: {
        canonical: TEVU_HOME_CANONICAL,
    },
    openGraph: {
        title: TEVU_HOME_TITLE,
        description: TEVU_HOME_META_DESCRIPTION,
        url: TEVU_HOME_CANONICAL,
        siteName: TEVU_SITE_NAME,
        type: 'website',
        images: [{ url: TEVU_OG_IMAGE, alt: 'Tevu [T]evu® — Manage every mile' }],
    },
    twitter: {
        card: 'summary_large_image',
        title: TEVU_HOME_TITLE,
        description: TEVU_HOME_META_DESCRIPTION,
        images: [TEVU_OG_IMAGE],
    },
    robots: {
        index: true,
        follow: true,
    },
    other: {
        'tevu:entity-description': TEVU_ENTITY_DESCRIPTION,
    },
};

export default function PublicMarketingHomePage() {
    const jsonLd = JSON.stringify(TEVU_JSON_LD);
    return (
        <>
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
            <MarketingHomepage />
        </>
    );
}