export type SendEmailInput = {
    to: string;
    subject: string;
    html: string;
    text?: string;
    tags?: string[];
};

export type SendEmailResult =
    | { ok: true; mode: 'sent'; id?: string }
    | { ok: true; mode: 'logged' }
    | { ok: false; error: string };

function mailgunEnv() {
    return {
        apiKey: process.env.MAILGUN_API_KEY?.trim() ?? '',
        domain: process.env.MAILGUN_DOMAIN?.trim() ?? '',
        from: process.env.MAILGUN_FROM?.trim() ?? '',
    };
}

export function mailgunConfigured(): boolean {
    const { apiKey, domain, from } = mailgunEnv();
    return Boolean(apiKey && domain && from);
}

export function setupEmailRemindersEnabled(): boolean {
    return process.env.SETUP_EMAIL_REMINDERS_ENABLED?.trim() === 'true';
}

export function shouldSendSetupReminderEmail(): boolean {
    return setupEmailRemindersEnabled() && mailgunConfigured();
}

/** Outbound mail via Mailgun HTTP API, or structured "would send" logs when disabled/misconfigured. */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
    const { apiKey, domain, from } = mailgunEnv();
    const to = input.to.trim();
    if (!to) {
        return { ok: false, error: 'Recipient is required.' };
    }

    const enabled = setupEmailRemindersEnabled();
    if (!enabled || !apiKey || !domain || !from) {
        console.info('[email] would send', {
            to,
            subject: input.subject,
            enabled,
            mailgunConfigured: Boolean(apiKey && domain && from),
            tags: input.tags ?? [],
        });
        return { ok: true, mode: 'logged' };
    }

    const body = new URLSearchParams();
    body.set('from', from);
    body.set('to', to);
    body.set('subject', input.subject);
    body.set('html', input.html);
    if (input.text) {
        body.set('text', input.text);
    }
    for (const tag of input.tags ?? []) {
        body.append('o:tag', tag);
    }

    const url = `https://api.mailgun.net/v3/${domain}/messages`;
    const auth = Buffer.from(`api:${apiKey}`).toString('base64');
    const response = await fetch(url, {
        method: 'POST',
        headers: {
            Authorization: `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body,
    });

    const raw = await response.text();
    if (!response.ok) {
        return { ok: false, error: `Mailgun ${response.status}: ${raw.slice(0, 240)}` };
    }

    let id: string | undefined;
    try {
        const parsed = JSON.parse(raw) as { id?: string };
        id = parsed.id;
    } catch {
        id = undefined;
    }

    return { ok: true, mode: 'sent', id };
}