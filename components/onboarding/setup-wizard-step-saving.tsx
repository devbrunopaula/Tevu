type SetupWizardStepSavingProps = {
    message: string;
};

/** Inline saver shown inside the setup modal — matches signup progress spinner styling. */
export function SetupWizardStepSaving({ message }: SetupWizardStepSavingProps) {
    return (
        <div
            className="flex flex-col items-center justify-center gap-4 rounded-lg border border-[#e0e6ed] bg-white/80 px-6 py-10 text-center dark:border-[#1b2e4b] dark:bg-[#0e1726]/80"
            data-setup-wizard-saving=""
            role="status"
            aria-live="polite"
        >
            <span
                className="inline-block h-10 w-10 animate-spin rounded-full border-[3px] border-primary/25 border-t-primary"
                data-setup-wizard-saving-spinner=""
                aria-hidden
            />
            <p className="font-nunito text-base font-semibold text-[#0e1726] dark:text-white">{message}</p>
        </div>
    );
}