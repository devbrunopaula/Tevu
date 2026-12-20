import { openApiDocument } from '@/lib/api/v1/openapi';

export const dynamic = 'force-dynamic';

export function GET() {
    return Response.json(openApiDocument, {
        headers: {
            'cache-control': 'public, max-age=300',
        },
    });
}
