/**
 * Labels for the signed-in device row on Account Settings → Security.
 * Uses a trimmed User-Agent; geo is not available in the browser here.
 */

export function sessionDeviceTitle(userAgent: string, standalone: boolean): string {
    const agent = userAgent.slice(0, 512);
    if (/iPhone/i.test(agent)) {
        return standalone ? 'iPhone (Home Screen App)' : 'iPhone';
    }
    if (/iPad/i.test(agent)) {
        return standalone ? 'iPad (Home Screen App)' : 'iPad';
    }
    if (/Android/i.test(agent)) {
        return standalone ? 'Android (Installed App)' : 'Android';
    }
    if (/Macintosh|Mac OS X/i.test(agent)) {
        return 'Mac';
    }
    if (/Windows/i.test(agent)) {
        return 'Windows';
    }
    const browser = browserName(agent);
    return browser ? `${browser}` : 'This browser';
}

export function sessionDeviceSubtitle(userAgent: string, standalone: boolean): string {
    const browser = browserName(userAgent.slice(0, 512));
    const parts: string[] = [];
    if (browser) {
        parts.push(browser);
    }
    if (standalone) {
        parts.push('Installed app');
    }
    parts.push('Current session');
    return parts.join(' · ');
}

function browserName(agent: string): string | null {
    if (/Edg\//i.test(agent)) {
        return 'Microsoft Edge';
    }
    if (/Chrome\//i.test(agent) && !/Edg\//i.test(agent)) {
        return 'Chrome';
    }
    if (/Firefox\//i.test(agent)) {
        return 'Firefox';
    }
    if (/Safari\//i.test(agent) && !/Chrome\//i.test(agent)) {
        return 'Safari';
    }
    return null;
}