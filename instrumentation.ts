export async function register() {
    // Next.js requires this export when the instrumentation hook is enabled.
}

export async function onRequestError(
    error: { digest?: string; message?: string; name?: string; stack?: string },
    request: { path: string; method: string; headers: { get(name: string): string | null } },
) {
    try {
        const { logAppError } = await import('@/lib/errors/log');
        await logAppError({
            source: request.path.startsWith('/api/') ? 'api' : 'server',
            route: request.path,
            httpMethod: request.method,
            errorName: error.name ?? 'Error',
            message: error.message ?? 'Server error',
            stack: error.stack ?? null,
            requestId: request.headers.get('x-request-id') || error.digest || crypto.randomUUID(),
            userAgent: request.headers.get('user-agent'),
        });
    } catch {
        // Never throw from the error hook.
    }
}
