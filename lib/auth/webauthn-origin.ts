/**
 * Relying party id and origin for one WebAuthn request.
 *
 * The hostname comes from `x-forwarded-host`, then `host`. The protocol comes
 * from `x-forwarded-proto`, then a same-host `origin` header, then http for
 * localhost and https everywhere else. Default ports are omitted so the value
 * matches the origin the browser puts in clientDataJSON, including an iOS
 * Home Screen session on the same host.
 */

export type HeaderSource = {
    get(name: string): string | null;
};

export type WebAuthnRelyingParty = {
    rpID: string;
    origin: string;
};

const HOSTNAME = /^(?:localhost|127\.0\.0\.1|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,})$/;

function firstValue(headerList: HeaderSource, name: string): string {
    const value = headerList.get(name);
    if (!value) {
        return '';
    }
    return value.split(',')[0]?.trim() ?? '';
}

function splitHost(rawHost: string): { hostname: string; port: string } {
    let url: URL;
    try {
        url = new URL(rawHost.includes('://') ? rawHost : `http://${rawHost}`);
    } catch {
        throw new Error('invalid host');
    }
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('invalid host');
    }
    const hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    if (!HOSTNAME.test(hostname) || hostname.length > 253) {
        throw new Error('invalid host');
    }
    return { hostname, port: url.port };
}

function formatOrigin(protocol: 'http' | 'https', hostname: string, port: string): string {
    const defaultPort = protocol === 'https' ? '443' : '80';
    if (!port || port === defaultPort) {
        return `${protocol}://${hostname}`;
    }
    return `${protocol}://${hostname}:${port}`;
}

export function webAuthnRelyingParty(headerList: HeaderSource): WebAuthnRelyingParty {
    const forwardedHost = firstValue(headerList, 'x-forwarded-host');
    const rawHost = forwardedHost || firstValue(headerList, 'host');
    if (!rawHost) {
        throw new Error('invalid host');
    }
    const { hostname, port } = splitHost(rawHost);
    const rpID = hostname;

    const forwardedProto = firstValue(headerList, 'x-forwarded-proto').toLowerCase();
    const originHeader = headerList.get('origin');
    let hinted: URL | null = null;
    if (originHeader && originHeader !== 'null') {
        try {
            const url = new URL(originHeader);
            if (!url.username && !url.password && url.pathname === '/' && !url.search && !url.hash && (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.toLowerCase() === rpID) {
                hinted = url;
            }
        } catch {
            hinted = null;
        }
    }

    let protocol: 'http' | 'https';
    if (forwardedProto === 'http' || forwardedProto === 'https') {
        protocol = forwardedProto;
    } else if (hinted) {
        protocol = hinted.protocol === 'http:' ? 'http' : 'https';
    } else if (rpID === 'localhost' || rpID === '127.0.0.1') {
        protocol = 'http';
    } else {
        protocol = 'https';
    }

    return { rpID, origin: formatOrigin(protocol, rpID, port) };
}
