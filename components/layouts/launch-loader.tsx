import { TevuLoader } from '@/components/elements/tevu-loader';

/** Full-viewport Option 1 animated T before the signed-in shell is ready. */
export function LaunchLoader() {
    return (
        <div data-launch-loader="true">
            <TevuLoader fullscreen centered={false} size="lg" label="Loading" />
        </div>
    );
}