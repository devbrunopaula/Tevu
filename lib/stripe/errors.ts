export class BillingConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'BillingConfigError';
    }
}

export class BillingHttpError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'BillingHttpError';
        this.status = status;
    }
}
