import { openApiDocument, openApiServerUrl } from '@/lib/api/v1/openapi';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return Response.json(
        {
            ...openApiDocument,
            servers: [{ url: openApiServerUrl(request) }],
        },
        {
            headers: {
                'cache-control': 'public, max-age=300',
            },
        },
    );
}
