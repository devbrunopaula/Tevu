import { TevuLoader } from '@/components/elements/tevu-loader';

/** Full-viewport Vristo spinner painted before the signed-in shell is ready. */
export function LaunchLoader() {
    return (
        <div data-launch-loader="true" className="fixed inset-0 z-[60] grid place-content-center bg-[#fafafa] dark:bg-[#060818]">
            <TevuLoader centered={false} size="lg" label="Loading" />
        </div>
    );
}
