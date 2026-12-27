import { handleCreateDocument, handleListDocuments } from '@/lib/api/v1/handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export function GET(request: Request, context: Context) {
    return runApi(() => handleListDocuments(request, serviceApiStore(), context.params.id));
}

export function POST(request: Request, context: Context) {
    return runApi(() => handleCreateDocument(request, serviceApiStore(), context.params.id));
}
