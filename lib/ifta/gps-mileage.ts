import { splitMileageByState } from '@/lib/ifta/state-mileage';
import type { StateMileageRow } from '@/lib/ifta/types';

export type GpsBreadcrumbPoint = {
    lat: number;
    lng: number;
    timestamp?: string;
};

export function breadcrumbsToCoordinates(points: readonly GpsBreadcrumbPoint[]): [number, number][] {
    return points
        .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng))
        .map((point) => [point.lng, point.lat] as [number, number]);
}

export function stateMileageFromBreadcrumbs(points: readonly GpsBreadcrumbPoint[]): StateMileageRow[] {
    return splitMileageByState(breadcrumbsToCoordinates(points));
}
