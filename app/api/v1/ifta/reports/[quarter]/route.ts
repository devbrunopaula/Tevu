import { handleIftaReport } from '@/lib/api/v1/ifta-telematics-handlers';
import { runApi, serviceApiStore } from '@/lib/api/v1/runtime';

export const dynamic = 'force-dynamic';

export function GET(request: Request, context: { params: { quarter: string } }) {
    return runApi(() => handleIftaReport(request, serviceApiStore(), context.params.quarter));
}
