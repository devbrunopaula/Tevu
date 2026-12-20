import { handleCreateLoad, handleListLoads } from '@/lib/api/v1/handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleListLoads(request, serviceApiStore()));
}

export function POST(request: Request) {
    return runApi(() => handleCreateLoad(request, serviceApiStore()));
}
