import { handleMotiveLocations } from '@/lib/api/v1/integrations-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleMotiveLocations(request, serviceApiStore()));
}
