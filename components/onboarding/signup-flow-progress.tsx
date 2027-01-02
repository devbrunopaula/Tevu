'use client';

type SignupFlowStep = 1 | 2 | 3;

const SignupFlowProgress = ({ step }: { step: SignupFlowStep }) => {
    const accountDone = step > 1;
    const workspaceDone = step > 2;

    return (
        <ol className="mb-6 flex flex-wrap items-center justify-center gap-2 text-xs font-semibold sm:gap-3 sm:text-sm" aria-label="Signup progress">
            <li className={`flex items-center gap-2 ${step === 1 ? 'text-primary' : 'text-success'}`}>
                <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${accountDone ? 'bg-success text-white' : step === 1 ? 'bg-primary text-white' : 'border border-[#e0e6ed] text-white-dark'}`}
                    aria-hidden
                >
                    {accountDone ? '✓' : '1'}
                </span>
                <span>Account</span>
            </li>
            <span className="hidden h-px w-6 bg-[#e0e6ed] dark:bg-[#1b2e4b] sm:inline" aria-hidden />
            <li className={`flex items-center gap-2 ${step === 2 ? 'text-primary' : workspaceDone ? 'text-success' : 'text-white-dark'}`}>
                <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${workspaceDone ? 'bg-success text-white' : step === 2 ? 'bg-primary text-white' : 'border border-[#e0e6ed] text-white-dark'}`}
                    aria-hidden
                >
                    {workspaceDone ? '✓' : '2'}
                </span>
                <span>Workspace</span>
            </li>
            <span className="hidden h-px w-6 bg-[#e0e6ed] dark:bg-[#1b2e4b] sm:inline" aria-hidden />
            <li className={`flex items-center gap-2 ${step === 3 ? 'text-primary' : 'text-white-dark'}`}>
                <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${step === 3 ? 'bg-primary text-white' : 'border border-[#e0e6ed] text-white-dark'}`}
                    aria-hidden
                >
                    3
                </span>
                <span>Launch</span>
            </li>
        </ol>
    );
};

export default SignupFlowProgress;