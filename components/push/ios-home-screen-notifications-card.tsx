'use client';

export const IOS_HOME_SCREEN_NOTIFICATIONS_COPY =
    'To get notifications on iPhone/iPad, add Tevu to your Home Screen: tap Share → Add to Home Screen, then open Tevu from there.';

type IosHomeScreenNotificationsCardProps = {
    onSkip: () => void;
    className?: string;
};

export function IosHomeScreenNotificationsCard({ onSkip, className = '' }: IosHomeScreenNotificationsCardProps) {
    return (
        <div
            className={`rounded-md border border-primary/30 bg-primary/5 p-4 dark:border-primary/40 dark:bg-primary/10 ${className}`}
            data-ios-home-screen-notifications-card=""
            role="status"
        >
            <p className="text-sm font-semibold text-black dark:text-white-light">Add Tevu to your Home Screen for alerts</p>
            <p className="mt-2 text-sm text-white-dark">{IOS_HOME_SCREEN_NOTIFICATIONS_COPY}</p>
            <button type="button" className="btn btn-outline-dark btn-sm mt-3" onClick={onSkip}>
                Skip for now
            </button>
        </div>
    );
}