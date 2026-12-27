'use client';

const OnboardingProgress = ({ step }: { step: 1 | 2 }) => {
    return (
        <ol className="mb-6 flex items-center justify-center gap-3 text-sm font-semibold" aria-label="Onboarding progress">
            <li className={`flex items-center gap-2 ${step === 1 ? 'text-primary' : 'text-success'}`}>
                <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 1 ? 'bg-primary text-white' : 'bg-success text-white'}`}
                    aria-hidden
                >
                    {step === 2 ? '✓' : '1'}
                </span>
                <span>Workspace</span>
            </li>
            <span className="h-px w-8 bg-[#e0e6ed] dark:bg-[#1b2e4b]" aria-hidden />
            <li className={`flex items-center gap-2 ${step === 2 ? 'text-primary' : 'text-white-dark'}`}>
                <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 2 ? 'bg-primary text-white' : 'border border-[#e0e6ed] text-white-dark'}`}
                    aria-hidden
                >
                    2
                </span>
                <span>Launch</span>
            </li>
        </ol>
    );
};

export default OnboardingProgress;