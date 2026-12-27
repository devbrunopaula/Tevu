import { getTranslation } from '@/i18n';
import { ReactNode } from 'react';

const LoadsHeader = ({ title, description, action }: { title: string; description: string; action?: ReactNode }) => {
    const { t } = getTranslation();

    return (
        <div className="mb-6 flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('tagline')}</p>
                <h1 className="mt-1 text-2xl font-bold text-black dark:text-white-light">{title}</h1>
                <p className="mt-2 max-w-3xl text-white-dark">{description}</p>
            </div>
            {action}
        </div>
    );
};

export default LoadsHeader;
