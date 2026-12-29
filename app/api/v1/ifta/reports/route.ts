import { handleIftaReports } from '@/lib/api/v1/ifta-telematics-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleIftaReports(request, serviceApiStore()));
}
