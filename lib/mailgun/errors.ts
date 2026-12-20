export class MailgunConfigError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'MailgunConfigError';
    }
}

export class MailgunHttpError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(message);
        this.name = 'MailgunHttpError';
        this.status = status;
    }
}