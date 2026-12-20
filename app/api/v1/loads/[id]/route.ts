import { handleGetLoad, handlePatchLoad } from '@/lib/api/v1/handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

type Context = { params: { id: string } };

export function GET(request: Request, context: Context) {
    return runApi(() => handleGetLoad(request, serviceApiStore(), context.params.id));
}

export function PATCH(request: Request, context: Context) {
    return runApi(() => handlePatchLoad(request, serviceApiStore(), context.params.id));
}
