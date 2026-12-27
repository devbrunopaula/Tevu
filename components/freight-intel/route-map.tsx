'use client';

import type { FreightRoute } from '@/lib/freight-intel/routing';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

type RouteMapProps = {
    route: FreightRoute | null;
    pickupLabel: string;
    dropoffLabel: string;
};

function bringLineForward(line: L.Polyline) {
    try {
        line.bringToFront();
    } catch {
        // Leaflet can throw if the SVG path is not attached yet on a freshly mounted map.
    }
}

export function RouteMap({ route, pickupLabel, dropoffLabel }: RouteMapProps) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);

    useEffect(() => {
        const host = hostRef.current;
        if (!host) return;
        let cancelled = false;
        let retry = 0;
        let resizeTimer = 0;

        const draw = () => {
            if (cancelled || !hostRef.current) return;
            if (host.clientWidth < 2 || host.clientHeight < 2) {
                retry = window.setTimeout(draw, 50);
                return;
            }
            if (!mapRef.current) {
                mapRef.current = L.map(host, { zoomControl: false, attributionControl: true, scrollWheelZoom: true });
                L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
                    attribution: 'Tiles &copy; Esri',
                    maxZoom: 18,
                }).addTo(mapRef.current);
            }
            const map = mapRef.current;
            map.invalidateSize();
            map.eachLayer((layer) => {
                if (layer instanceof L.TileLayer) return;
                map.removeLayer(layer);
            });

            if (!route) {
                map.setView([39.5, -98.35], 4);
                return;
            }

            const loaded = route.loadedPath.map((point) => [point.lat, point.lon] as [number, number]);
            if (loaded.length > 1) {
                L.polyline(loaded, { color: '#2563eb', weight: 4, opacity: 0.9 }).addTo(map);
            }
            if (route.deadheadPath.length > 1) {
                const deadheadLine = route.deadheadPath.map((point) => [point.lat, point.lon] as [number, number]);
                bringLineForward(L.polyline(deadheadLine, { color: '#ffffff', weight: 8, opacity: 0.95 }).addTo(map));
                bringLineForward(L.polyline(deadheadLine, { color: '#d97706', weight: 5, dashArray: '8 6', opacity: 1 }).addTo(map));
            }

            L.circleMarker([route.pickup.lat, route.pickup.lon], {
                radius: 8,
                color: '#ffffff',
                weight: 2,
                fillColor: '#2563eb',
                fillOpacity: 1,
            })
                .addTo(map)
                .bindTooltip(pickupLabel, { permanent: true, direction: 'bottom', className: 'freight-intel-pin' });

            if (route.dropoff && dropoffLabel.trim()) {
                L.circleMarker([route.dropoff.lat, route.dropoff.lon], {
                    radius: 8,
                    color: '#ffffff',
                    weight: 2,
                    fillColor: '#e11d48',
                    fillOpacity: 1,
                })
                    .addTo(map)
                    .bindTooltip(dropoffLabel, { permanent: true, direction: 'top', className: 'freight-intel-pin' });
            }

            if (route.deadheadFrom) {
                const deadheadLabel =
                    route.deadheadFrom.city && route.deadheadFrom.city !== 'Deadhead'
                        ? `${route.deadheadFrom.city}, ${route.deadheadFrom.state}`
                        : 'Deadhead start';
                L.circleMarker([route.deadheadFrom.lat, route.deadheadFrom.lon], {
                    radius: 6,
                    color: '#ffffff',
                    weight: 2,
                    fillColor: '#d97706',
                    fillOpacity: 1,
                })
                    .addTo(map)
                    .bindTooltip(deadheadLabel, { permanent: true, direction: 'bottom', className: 'freight-intel-pin' });
            }

            const boundsPoints: [number, number][] = [
                ...loaded,
                ...route.deadheadPath.map((point) => [point.lat, point.lon] as [number, number]),
                [route.pickup.lat, route.pickup.lon],
            ];
            if (route.dropoff) boundsPoints.push([route.dropoff.lat, route.dropoff.lon]);
            const bounds = L.latLngBounds(boundsPoints);
            map.fitBounds(bounds.pad(0.28));
            resizeTimer = window.setTimeout(() => map.invalidateSize(), 80);
        };

        draw();
        return () => {
            cancelled = true;
            window.clearTimeout(retry);
            window.clearTimeout(resizeTimer);
        };
    }, [dropoffLabel, pickupLabel, route]);

    useEffect(() => {
        return () => {
            mapRef.current?.remove();
            mapRef.current = null;
        };
    }, []);

    return <div ref={hostRef} className="h-full w-full" data-testid="freight-intel-route-map" />;
}
