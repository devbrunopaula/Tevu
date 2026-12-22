/** Keep Tevu `body.dark` and Mantine `data-mantine-color-scheme` in sync. */
export function applyDocumentDarkAppearance(isDark: boolean): void {
    if (typeof document === 'undefined') {
        return;
    }
    document.body.classList.toggle('dark', isDark);
    document.documentElement.setAttribute('data-mantine-color-scheme', isDark ? 'dark' : 'light');
}