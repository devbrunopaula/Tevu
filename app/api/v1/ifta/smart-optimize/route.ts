import { handleSmartOptimize } from '@/lib/api/v1/ifta-telematics-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function POST(request: Request) {
    return runApi(() => handleSmartOptimize(request, serviceApiStore()));
}
