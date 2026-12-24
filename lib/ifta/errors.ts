export class RouteCompareError extends Error {
    readonly status: number;
    readonly code: string;

    constructor(message: string, status = 400, code = 'route_compare_error') {
        super(message);
        this.name = 'RouteCompareError';
        this.status = status;
        this.code = code;
    }
}