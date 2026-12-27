import { APP_VERSION_LABEL } from '@/lib/app-version';

export function AppVersionLabel({ className = '' }: { className?: string }) {
    return (
        <p className={`text-center text-[11px] ${className}`.trim()} data-app-version>
            {APP_VERSION_LABEL}
        </p>
    );
}
