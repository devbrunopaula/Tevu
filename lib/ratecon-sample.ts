/**
 * Fictional rate confirmation used by the importer and parser tests.
 * Cities, bill number, and broker name are synthetic. This is not a carrier document.
 */
export const SAMPLE_RATE_CONFIRMATION_TEXT = `SYNTHETIC RATE CONFIRMATION
Fictional sample for Dashve parser testing. Not a carrier document.

Freight Bill: FB-440218
Broker / Agent: Northwind Logistics

Origin: Jacksonville, FL
Destination: Dallas, TX

Pickup Date: 03/02/2026
Delivery Date: 03/04/2026

Loaded Miles: 918
Linehaul: $2,286.00
Fuel Surcharge: $247.86
Accessorials: $75.00
BCO Share: 65%
`;
