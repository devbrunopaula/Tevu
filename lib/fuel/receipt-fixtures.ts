/**
 * Text layers from validated truck-stop receipt layouts.
 * Brand marks that are drawn as logos are omitted on purpose when the
 * printed text does not include them.
 */

export const TA_PETRO_RECEIPT_TEXT = `TA Truck Stop Amarillo #0055
7000 E. Interstate 40
Amarillo TX 79118-6929
Wed Dec 16, 2026
Receipt: 99075609
Invoice NO: 74216
COMDATA
Auth. Code: 753418
VehicleID: 581906
DIESEL #2 91.657 gal @ $4.499/gal = $412.36
DEF 11.151 gal @ $4.899/gal = $54.63
`;

export const PILOT_FLYING_J_RECEIPT_TEXT = `Store 735
7112 I-10 W
Orange, TX 77632
12/08/2026
Receipt: 99049246
1 TrDsl $5.139 $264.47
Pump: 26
Gallons: 51.463
Price/Gal: $0.000
COMDA
Authorization: 716070
Vehicle ID: XXXXXX
Thank you for visiting Pilot Flying J
`;

export const LOVES_RECEIPT_TEXT = `STORE 326
3205 Five Chop Rd.
Orangeburg, SC 29115
10/24/2026
Tkt #99740573
TRKDS
Pump: 22
Gallons: 18.356
Price / Gal: 5.649
Total: 103.69
TCH Fleet
Auth No: 327183
INVOICE# 89133
VehicleID 581906
`;

/** Same Love's layout with the ticket number removed, so auth-code dedupe can run. */
export const LOVES_RECEIPT_WITHOUT_TICKET_TEXT = LOVES_RECEIPT_TEXT.replace('Tkt #99740573\n', '');
