import type Stripe from 'stripe';

/**
 * The Stripe calls this billing integration makes. Routes adapt the SDK client
 * to this surface so tests can substitute it without hitting the network.
 */
export type BillingStripeClient = {
    customers: {
        create(params: Stripe.CustomerCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Customer>;
    };
    checkout: {
        sessions: {
            create(params: Stripe.Checkout.SessionCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Checkout.Session>;
        };
    };
    billingPortal: {
        sessions: {
            create(params: Stripe.BillingPortal.SessionCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.BillingPortal.Session>;
        };
    };
    webhooks: {
        constructEvent(payload: string, header: string, secret: string): Stripe.Event;
    };
    subscriptions: {
        retrieve(id: string, params?: Stripe.SubscriptionRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Subscription>;
    };
    invoices: {
        retrieve(id: string, params?: Stripe.InvoiceRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Invoice>;
    };
    charges: {
        retrieve(id: string, params?: Stripe.ChargeRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Charge>;
    };
    invoicePayments: {
        list(params: Stripe.InvoicePaymentListParams, options?: Stripe.RequestOptions): Promise<Stripe.ApiList<Stripe.InvoicePayment>>;
    };
};
