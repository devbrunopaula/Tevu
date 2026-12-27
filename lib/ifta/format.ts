export function formatDriveDuration(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.round((total % 3600) / 60);
    if (hours <= 0) {
        return `${minutes} min`;
    }
    if (minutes <= 0) {
        return `${hours} hr`;
    }
    return `${hours} hr ${minutes} min`;
}