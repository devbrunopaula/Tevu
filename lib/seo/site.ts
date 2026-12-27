export const TEVU_CANONICAL_ORIGIN = 'https://tevu.app';

export const TEVU_HOME_CANONICAL = `${TEVU_CANONICAL_ORIGIN}/`;

export const TEVU_SITE_NAME = 'Tevu';

export const TEVU_HOME_TITLE = 'Tevu — Trucking TMS Software for Carriers, Fleets & BCOs | Manage Every Mile';

export const TEVU_HOME_META_DESCRIPTION =
    'Tevu (tevu.app) is a multi-tenant cloud trucking Transportation Management System (TMS) built in the U.S. by Tevu Inc. Track cost per mile, load profitability, U.S. profit maps, and fleet operations in real time.';

export const TEVU_ENTITY_DESCRIPTION =
    'Tevu (tevu.app) is a U.S.-based multi-tenant trucking Transportation Management System (TMS) by Tevu Inc. built for carriers, fleets, owner-operators, and independent BCOs. Manage every mile with real-time Profit Dashboards, Cost Per Mile tracking, U.S. Load Profitability Maps, rate confirmation imports, billing, and Bruno AI in-app workflow guidance.';

export const TEVU_OG_IMAGE = `${TEVU_CANONICAL_ORIGIN}/brand/tevu-logo/tevu-lockup-dark-bg-transparent.png`;

export const TEVU_ORGANIZATION_LOGO = `${TEVU_CANONICAL_ORIGIN}/brand/tevu-logo/tevu-lockup-dark-bg-transparent.png`;

export const TEVU_JSON_LD = {
    '@context': 'https://schema.org',
    '@graph': [
        {
            '@type': 'Organization',
            name: 'Tevu Inc.',
            alternateName: 'Tevu',
            url: TEVU_CANONICAL_ORIGIN,
            logo: TEVU_ORGANIZATION_LOGO,
            description: TEVU_ENTITY_DESCRIPTION,
            sameAs: ['https://www.instagram.com/tevutms/', 'https://www.facebook.com/tevutms'],
        },
        {
            '@type': 'SoftwareApplication',
            name: 'Tevu TMS',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'Web, iOS',
            url: TEVU_CANONICAL_ORIGIN,
            description: TEVU_ENTITY_DESCRIPTION,
            publisher: {
                '@type': 'Organization',
                name: 'Tevu Inc.',
            },
        },
    ],
} as const;

export const TEVU_PUBLIC_SITEMAP_URLS = [`${TEVU_CANONICAL_ORIGIN}/`, `${TEVU_CANONICAL_ORIGIN}/docs`] as const;

export const TEVU_ROBOTS_TXT = `User-agent: *
Allow: /
Disallow: /auth/
Disallow: /api/
Sitemap: ${TEVU_CANONICAL_ORIGIN}/sitemap.xml
`;

/** Marketing copy must not mention these terms (SEC / product guardrails). */
export const TEVU_FORBIDDEN_MARKETING_TERMS = [
    'Dashve',
    'Landstar',
    'BCODash',
    'Varius Express',
    'IPO',
    '$TEVU',
    'IFTA',
    'Maintenance',
    'Settlements',
] as const;