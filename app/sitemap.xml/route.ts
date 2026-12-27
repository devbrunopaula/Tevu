import { TEVU_PUBLIC_SITEMAP_URLS } from '@/lib/seo/site';
import { NextResponse } from 'next/server';

function buildSitemapXml(urls: readonly string[]): string {
    const body = urls.map((loc) => `  <url><loc>${loc}</loc></url>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${body}
</urlset>
`;
}

export function GET() {
    return new NextResponse(buildSitemapXml(TEVU_PUBLIC_SITEMAP_URLS), {
        status: 200,
        headers: {
            'content-type': 'application/xml; charset=utf-8',
            'cache-control': 'public, max-age=3600',
        },
    });
}