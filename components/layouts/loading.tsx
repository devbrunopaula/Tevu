import { TevuLoader } from '@/components/elements/tevu-loader';

/** Theme-hydration loader — same TevuLoader as launch, no Vristo indigo dots. */
export default function Loading() {
    return <TevuLoader fullscreen centered={false} size="lg" label="Loading" />;
}