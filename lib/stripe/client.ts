import type Stripe from 'stripe';

/**
 * The Stripe calls this billing integration makes. Routes adapt the SDK client
 * to this surface so tests can substitute it without hitting the network.
 */
export type BillingStripeClient = {
    customers: {
        create(params: Stripe.CustomerCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Customer>;
        retrieve?(id: string, params?: Stripe.CustomerRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Customer | Stripe.DeletedCustomer>;
        update?(id: string, params: Stripe.CustomerUpdateParams, options?: Stripe.RequestOptions): Promise<Stripe.Customer>;
    };
    webhooks: {
        constructEvent(payload: string, header: string, secret: string): Stripe.Event;
    };
    subscriptions: {
        retrieve(id: string, params?: Stripe.SubscriptionRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Subscription>;
        create?(params: Stripe.SubscriptionCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.Subscription>;
        update?(id: string, params: Stripe.SubscriptionUpdateParams, options?: Stripe.RequestOptions): Promise<Stripe.Subscription>;
    };
    invoices: {
        retrieve(id: string, params?: Stripe.InvoiceRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Invoice>;
        list?(params: Stripe.InvoiceListParams, options?: Stripe.RequestOptions): Promise<Stripe.ApiList<Stripe.Invoice>>;
        createPreview?(params: Stripe.InvoiceCreatePreviewParams, options?: Stripe.RequestOptions): Promise<Stripe.Invoice>;
    };
    charges: {
        retrieve(id: string, params?: Stripe.ChargeRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.Charge>;
    };
    invoicePayments: {
        list(params: Stripe.InvoicePaymentListParams, options?: Stripe.RequestOptions): Promise<Stripe.ApiList<Stripe.InvoicePayment>>;
    };
    setupIntents?: {
        create(params: Stripe.SetupIntentCreateParams, options?: Stripe.RequestOptions): Promise<Stripe.SetupIntent>;
    };
    paymentMethods?: {
        list(params: Stripe.PaymentMethodListParams, options?: Stripe.RequestOptions): Promise<Stripe.ApiList<Stripe.PaymentMethod>>;
        retrieve(id: string, params?: Stripe.PaymentMethodRetrieveParams, options?: Stripe.RequestOptions): Promise<Stripe.PaymentMethod>;
        detach(id: string, params?: Stripe.PaymentMethodDetachParams, options?: Stripe.RequestOptions): Promise<Stripe.PaymentMethod>;
        attach?(id: string, params: Stripe.PaymentMethodAttachParams, options?: Stripe.RequestOptions): Promise<Stripe.PaymentMethod>;
    };
};
