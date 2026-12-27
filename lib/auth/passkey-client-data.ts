export function challengeFromClientData(clientDataJSON: string): string | null {
    try {
        const decoded = Buffer.from(clientDataJSON, 'base64url').toString('utf8');
        const parsed = JSON.parse(decoded) as { challenge?: unknown };
        if (typeof parsed.challenge !== 'string' || parsed.challenge.length === 0 || parsed.challenge.length > 512) {
            return null;
        }
        return parsed.challenge;
    } catch {
        return null;
    }
}

export function credentialIdOf(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }
    const id = value.trim();
    if (!id || id.length > 1024 || !/^[A-Za-z0-9_-]+={0,2}$/.test(id)) {
        return null;
    }
    return id;
}
