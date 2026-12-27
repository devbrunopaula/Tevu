import ProviderComponent from '@/components/layouts/provider-component';
import { documentShellFromAccess } from '@/lib/auth/document-shell';
import { getShellAccess } from '@/lib/auth/session';
import { headers } from 'next/headers';

/**
 * Resolves theme and layout after the document shell has already flushed.
 * Avatar signing stays out of this lookup so the spinner is not held for storage.
 */
export async function RootAccessProviders({ children }: { children: React.ReactNode }) {
    const pathname = headers().get('x-dashve-pathname') ?? '';
    let access = null;
    try {
        access = await getShellAccess();
    } catch {
        access = null;
    }
    const shell = documentShellFromAccess(pathname, access);
    return (
        <ProviderComponent
            initialProfileTheme={shell.initialProfileTheme}
            initialHideLeftNav={shell.initialHideLeftNav}
            initialLanguage={shell.initialLanguage}
            initialLayout={shell.initialLayout}
        >
            {children}
        </ProviderComponent>
    );
}
