import { getTranslation } from '@/i18n';

const SetupNotice = () => {
    const { t } = getTranslation();

    return (
        <main className="grid min-h-screen w-full max-w-full place-content-center overflow-x-clip bg-[#fafafa] px-6 py-16 text-black dark:bg-[#060818] dark:text-white">
            <div className="panel w-full min-w-0 max-w-xl">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('tagline')}</p>
                <h1 className="mt-2 text-2xl font-bold">Supabase is not configured</h1>
                <p className="mt-3 leading-relaxed text-white-dark">
                    This environment does not have Supabase Auth credentials yet. Set <code className="text-black dark:text-white">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                    <code className="text-black dark:text-white">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>, then rebuild. Copy the names from{' '}
                    <code className="text-black dark:text-white">.env.example</code> into <code className="text-black dark:text-white">.env.local</code>. Real keys stay out of git.
                </p>
            </div>
        </main>
    );
};

export default SetupNotice;
