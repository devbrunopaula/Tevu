import { handleDashboardSummary } from '@/lib/fleet-overview/api-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
    return runApi(() => handleDashboardSummary(request, serviceApiStore()));
}