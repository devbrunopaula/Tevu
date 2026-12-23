declare module 'openrouteservice-js' {
    type OrsDirectionsResponse = Record<string, unknown>;

    type OrsGeocodeResponse = Record<string, unknown>;

    export type OrsClientArgs = {
        api_key: string;
        host?: string;
        api_version?: string;
        timeout?: number;
    };

    export class OrsGeocode {
        constructor(args: OrsClientArgs);
        geocode(args: Record<string, unknown>): Promise<OrsGeocodeResponse>;
    }

    export class OrsDirections {
        constructor(args: OrsClientArgs);
        calculate(args: Record<string, unknown>): Promise<OrsDirectionsResponse>;
    }

    const Openrouteservice: {
        Geocode: typeof OrsGeocode;
        Directions: typeof OrsDirections;
    };

    export default Openrouteservice;
}