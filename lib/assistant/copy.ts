export const BRUNO_GREETING = "Hi! I'm Bruno. Ask me anything about your loads, billing, fuel, or settings.";

export const BRUNO_STARTER_CHIPS = [
    'How do I create a load?',
    'How does Load Billing work?',
    'How do I track fuel receipts?',
    'How do I invite a driver?',
] as const;

export const BRUNO_UNAVAILABLE = 'Bruno is not available in this environment yet.';
export const BRUNO_TRY_AGAIN = 'Bruno could not answer just now. Try again in a moment.';
export const BRUNO_RATE_LIMIT = 'Bruno is getting a lot of questions. Wait a minute and try again.';
export const BRUNO_AUTH_REQUIRED = 'Authentication required.';
export const BRUNO_DISABLED = 'Bruno is turned off right now.';
export const BRUNO_PLAN_BLOCKED = 'Bruno is not included on this plan yet.';
export const BRUNO_DAILY_LIMIT = "Bruno has reached today's question limit. Try again tomorrow.";
export const BRUNO_SPEND_CAP = "Bruno is paused for now because this month's usage limit was reached.";
export const BRUNO_ADMIN_GREETING = "Hi, I'm Bruno! Ask me anything about loads, billing, fuel, or settings.";
export const BRUNO_ADMIN_PERSONALITY = "Be friendly and concise. Never share one company's data with another.";
export const BRUNO_ADMIN_CHIPS = ['How do I create a load?', 'How does Load Billing work?', 'How do I upload fuel receipts?'] as const;
export const BRUNO_OPEN_EVENT = 'bruno:open';
