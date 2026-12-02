// The countries the shop delivers to, how each one writes an address, and which delivery zone it
// is in. Safe to use in the browser: there is no database code in here.
//
// The list, and each capital's position (where a parcel enters the country, see lib/courier.ts),
// come from Natural Earth (public domain, naturalearthdata.com). The English names come from the
// Unicode CLDR, the same names browsers use.

import { SHOP_COUNTRY } from "@/lib/site";

export type Zone = "europe" | "world";
export type Country = { code: string; name: string; zone: Zone; lat: number; lng: number };

// Places most European carriers don't deliver to at the moment. Take a code out to deliver there.
export const NOT_DELIVERED_TO = ["BY", "CU", "IR", "KP", "RU", "SY"];

// "code;zone;latitude;longitude;name", zone "e" for Europe and "w" for the rest of the world.
const DATA =
  "AD;e;42.5;1.52;Andorra|AE;w;24.47;54.37;United Arab Emirates|AF;w;34.52;69.18;Afghanistan|" +
  "AG;w;17.12;-61.85;Antigua & Barbuda|AI;w;18.24;-63.03;Anguilla|AL;e;41.33;19.82;Albania|" +
  "AM;w;40.18;44.51;Armenia|AO;w;-8.84;13.23;Angola|AR;w;-34.6;-58.4;Argentina|" +
  "AS;w;-14.28;-170.71;American Samoa|AT;e;48.2;16.36;Austria|AU;w;-35.28;149.13;Australia|" +
  "AW;w;12.53;-70.03;Aruba|AX;e;60.1;19.95;Åland Islands|AZ;w;40.4;49.86;Azerbaijan|" +
  "BA;e;43.85;18.38;Bosnia & Herzegovina|BB;w;13.1;-59.62;Barbados|BD;w;23.73;90.41;Bangladesh|" +
  "BE;e;50.84;4.33;Belgium|BF;w;12.37;-1.53;Burkina Faso|BG;e;42.69;23.31;Bulgaria|BH;w;26.24;50.58;Bahrain|" +
  "BI;w;-3.38;29.36;Burundi|BJ;w;6.4;2.52;Benin|BL;w;17.9;-62.83;St. Barthélemy|BM;w;32.29;-64.78;Bermuda|" +
  "BN;w;4.88;114.93;Brunei|BO;w;-19.04;-65.26;Bolivia|BR;w;-15.78;-47.92;Brazil|BS;w;25.08;-77.35;Bahamas|" +
  "BT;w;27.47;89.64;Bhutan|BW;w;-24.65;25.91;Botswana|BY;e;53.9;27.56;Belarus|BZ;w;17.25;-88.77;Belize|" +
  "CA;w;45.42;-75.7;Canada|CD;w;-4.33;15.31;Congo - Kinshasa|CF;w;4.37;18.56;Central African Republic|" +
  "CG;w;-4.26;15.28;Congo - Brazzaville|CH;e;46.92;7.47;Switzerland|CI;w;6.82;-5.28;Côte d’Ivoire|" +
  "CK;w;-21.2;-159.79;Cook Islands|CL;w;-33.45;-70.67;Chile|CM;w;3.87;11.51;Cameroon|CN;w;39.93;116.39;China|" +
  "CO;w;4.6;-74.09;Colombia|CR;w;9.94;-84.09;Costa Rica|CU;w;23.13;-82.37;Cuba|CV;w;14.92;-23.52;Cape Verde|" +
  "CW;w;12.2;-69.02;Curaçao|CY;e;35.17;33.37;Cyprus|CZ;e;50.09;14.46;Czechia|DE;e;52.52;13.4;Germany|" +
  "DJ;w;11.6;43.15;Djibouti|DK;e;55.68;12.56;Denmark|DM;w;15.3;-61.39;Dominica|" +
  "DO;w;18.47;-69.9;Dominican Republic|DZ;w;36.77;3.05;Algeria|EC;w;-0.21;-78.5;Ecuador|" +
  "EE;e;59.43;24.73;Estonia|EG;w;30.05;31.25;Egypt|EH;w;26.12;-9.65;Western Sahara|ER;w;15.33;38.93;Eritrea|" +
  "ES;e;40.4;-3.69;Spain|ET;w;9.04;38.7;Ethiopia|FI;e;60.18;24.93;Finland|FJ;w;-18.13;178.44;Fiji|" +
  "FK;w;-51.7;-57.85;Falkland Islands|FM;w;6.92;158.15;Micronesia|FO;e;62.03;-6.82;Faroe Islands|" +
  "FR;e;48.87;2.33;France|GA;w;0.39;9.46;Gabon|GB;e;51.5;-0.12;United Kingdom|GD;w;12.05;-61.74;Grenada|" +
  "GE;w;41.73;44.79;Georgia|GG;e;49.46;-2.56;Guernsey|GH;w;5.55;-0.22;Ghana|GL;w;64.2;-51.73;Greenland|" +
  "GM;w;13.45;-16.59;Gambia|GN;w;9.53;-13.68;Guinea|GQ;w;3.75;8.78;Equatorial Guinea|GR;e;37.99;23.73;Greece|" +
  "GT;w;14.62;-90.53;Guatemala|GU;w;13.47;144.75;Guam|GW;w;11.87;-15.6;Guinea-Bissau|GY;w;6.8;-58.17;Guyana|" +
  "HK;w;22.31;114.18;Hong Kong SAR China|HN;w;14.1;-87.22;Honduras|HR;e;45.8;16.0;Croatia|" +
  "HT;w;18.54;-72.34;Haiti|HU;e;47.5;19.08;Hungary|ID;w;-6.17;106.83;Indonesia|IE;e;53.34;-6.25;Ireland|" +
  "IL;w;31.78;35.21;Israel|IM;e;54.15;-4.48;Isle of Man|IN;w;28.6;77.2;India|IQ;w;33.34;44.39;Iraq|" +
  "IR;w;35.67;51.42;Iran|IS;e;64.15;-21.95;Iceland|IT;e;41.9;12.48;Italy|JE;e;49.22;-2.09;Jersey|" +
  "JM;w;17.98;-76.77;Jamaica|JO;w;31.95;35.93;Jordan|JP;w;35.69;139.75;Japan|KE;w;-1.28;36.81;Kenya|" +
  "KG;w;42.88;74.58;Kyrgyzstan|KH;w;11.55;104.91;Cambodia|KI;w;1.34;173.02;Kiribati|KM;w;-11.7;43.24;Comoros|" +
  "KN;w;17.3;-62.72;St. Kitts & Nevis|KP;w;39.02;125.75;North Korea|KR;w;37.57;127.0;South Korea|" +
  "KW;w;29.37;47.98;Kuwait|KY;w;19.28;-81.33;Cayman Islands|KZ;w;51.18;71.43;Kazakhstan|LA;w;17.97;102.6;Laos|" +
  "LB;w;33.87;35.51;Lebanon|LC;w;14.0;-61.0;St. Lucia|LI;e;47.13;9.52;Liechtenstein|LK;w;6.93;79.86;Sri Lanka|" +
  "LR;w;6.31;-10.8;Liberia|LS;w;-29.32;27.48;Lesotho|LT;e;54.68;25.32;Lithuania|LU;e;49.61;6.13;Luxembourg|" +
  "LV;e;56.95;24.1;Latvia|LY;w;32.89;13.18;Libya|MA;w;34.03;-6.84;Morocco|MC;e;43.74;7.41;Monaco|" +
  "MD;e;47.01;28.86;Moldova|ME;e;42.47;19.27;Montenegro|MF;w;18.08;-63.05;St. Martin|" +
  "MG;w;-18.91;47.51;Madagascar|MH;w;7.1;171.38;Marshall Islands|MK;e;42.0;21.43;North Macedonia|" +
  "ML;w;12.65;-8.0;Mali|MM;w;19.77;96.12;Myanmar (Burma)|MN;w;47.92;106.91;Mongolia|" +
  "MO;w;22.2;113.55;Macao SAR China|MP;w;15.21;145.75;Northern Mariana Islands|MR;w;18.09;-15.98;Mauritania|" +
  "MS;w;16.74;-62.19;Montserrat|MT;e;35.9;14.51;Malta|MU;w;-20.17;57.5;Mauritius|MV;w;4.17;73.5;Maldives|" +
  "MW;w;-13.98;33.78;Malawi|MX;w;19.44;-99.13;Mexico|MY;w;3.17;101.7;Malaysia|MZ;w;-25.95;32.59;Mozambique|" +
  "NA;w;-22.57;17.08;Namibia|NC;w;-22.26;166.44;New Caledonia|NE;w;13.52;2.11;Niger|" +
  "NF;w;-29.03;167.95;Norfolk Island|NG;w;9.09;7.53;Nigeria|NI;w;12.15;-86.27;Nicaragua|" +
  "NL;e;52.35;4.91;Netherlands|NO;e;59.92;10.75;Norway|NP;w;27.72;85.31;Nepal|NR;w;-0.52;166.93;Nauru|" +
  "NU;w;-19.05;-169.86;Niue|NZ;w;-41.3;174.78;New Zealand|OM;w;23.61;58.59;Oman|PA;w;8.97;-79.53;Panama|" +
  "PE;w;-12.05;-77.05;Peru|PF;w;-17.53;-149.57;French Polynesia|PG;w;-9.46;147.19;Papua New Guinea|" +
  "PH;w;14.61;120.98;Philippines|PK;w;33.7;73.16;Pakistan|PL;e;52.25;21.0;Poland|" +
  "PM;w;47.04;-56.33;St. Pierre & Miquelon|PN;w;-24.36;-128.32;Pitcairn Islands|PR;w;18.44;-66.13;Puerto Rico|" +
  "PS;w;31.53;34.45;Palestinian Territories|PT;e;38.72;-9.15;Portugal|PW;w;7.49;134.63;Palau|" +
  "PY;w;-25.29;-57.64;Paraguay|QA;w;25.29;51.53;Qatar|RO;e;44.44;26.1;Romania|RS;e;44.82;20.47;Serbia|" +
  "RU;e;55.75;37.61;Russia|RW;w;-1.95;30.06;Rwanda|SA;w;24.64;46.77;Saudi Arabia|" +
  "SB;w;-9.44;159.95;Solomon Islands|SC;w;-4.62;55.45;Seychelles|SD;w;15.59;32.53;Sudan|SE;e;59.35;18.1;Sweden|" +
  "SG;w;1.29;103.85;Singapore|SH;w;-15.95;-5.71;St. Helena|SI;e;46.06;14.51;Slovenia|SK;e;48.15;17.12;Slovakia|" +
  "SL;w;8.47;-13.24;Sierra Leone|SM;e;43.94;12.44;San Marino|SN;w;14.72;-17.48;Senegal|SO;w;2.07;45.36;Somalia|" +
  "SR;w;5.84;-55.17;Suriname|SS;w;4.09;30.68;South Sudan|ST;w;0.33;6.73;São Tomé & Príncipe|" +
  "SV;w;13.71;-89.2;El Salvador|SX;w;18.04;-63.07;Sint Maarten|SY;w;33.5;36.3;Syria|SZ;w;-26.32;31.13;Eswatini|" +
  "TC;w;21.47;-71.14;Turks & Caicos Islands|TD;w;12.12;15.05;Chad|TG;w;6.13;1.22;Togo|" +
  "TH;w;13.75;100.51;Thailand|TJ;w;38.56;68.77;Tajikistan|TL;w;-8.56;125.58;Timor-Leste|" +
  "TM;w;37.95;58.38;Turkmenistan|TN;w;36.8;10.18;Tunisia|TO;w;-21.14;-175.22;Tonga|TR;w;39.93;32.86;Türkiye|" +
  "TT;w;10.65;-61.52;Trinidad & Tobago|TV;w;-8.52;179.22;Tuvalu|TW;w;25.04;121.57;Taiwan|" +
  "TZ;w;-6.8;39.27;Tanzania|UA;e;50.44;30.51;Ukraine|UG;w;0.32;32.58;Uganda|US;w;38.9;-77.01;United States|" +
  "UY;w;-34.86;-56.17;Uruguay|UZ;w;41.31;69.29;Uzbekistan|VA;e;41.9;12.45;Vatican City|" +
  "VC;w;13.15;-61.21;St. Vincent & Grenadines|VE;w;10.5;-66.92;Venezuela|" +
  "VG;w;18.43;-64.64;British Virgin Islands|VI;w;17.75;-64.75;U.S. Virgin Islands|VN;w;21.04;105.85;Vietnam|" +
  "VU;w;-17.73;168.32;Vanuatu|WF;w;-14.29;-178.14;Wallis & Futuna|WS;w;-13.84;-171.74;Samoa|" +
  "XK;e;42.59;20.86;Kosovo|YE;w;15.36;44.2;Yemen|ZA;w;-29.12;26.23;South Africa|ZM;w;-15.41;28.28;Zambia|" +
  "ZW;w;-17.82;31.04;Zimbabwe";

export const COUNTRIES: Country[] = DATA.split("|")
  .map((row) => {
    const [code, zone, lat, lng, name] = row.split(";");
    return { code, name, zone: zone === "e" ? ("europe" as const) : ("world" as const), lat: Number(lat), lng: Number(lng) };
  })
  .filter((country) => !NOT_DELIVERED_TO.includes(country.code))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const BY_CODE = new Map(COUNTRIES.map((country) => [country.code, country]));

export function findCountry(code: string | null | undefined): Country | null {
  return (code && BY_CODE.get(code.toUpperCase())) || null;
}

export function countryName(code: string | null | undefined): string {
  return findCountry(code)?.name ?? code ?? "";
}

// ---------- how an address is written ----------

type PostalRule = { label: string; pattern: RegExp; example: string };
export type AddressFormat = {
  // The line between the town and the country: a state, province or county. null: not asked for.
  region: { label: string; required: boolean } | null;
  // null: the country has no postal codes, so the field isn't shown at all.
  postal: { label: string; required: boolean; pattern: RegExp | null; example: string | null } | null;
  // "Springfield, IL 62704" (town, region, code on one line) instead of "75001 Paris".
  cityFirst: boolean;
};

const digits = (count: number, example: string): PostalRule => ({ label: "Postal code", pattern: new RegExp(`^\\d{${count}}$`), example });

// Countries whose postal codes we check, and the shape they have.
const POSTAL: Record<string, PostalRule> = {
  US: { label: "ZIP code", pattern: /^\d{5}(-\d{4})?$/, example: "10001" },
  CA: { label: "Postal code", pattern: /^[A-Z]\d[A-Z] ?\d[A-Z]\d$/i, example: "K1A 0B1" },
  GB: { label: "Postcode", pattern: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/i, example: "SW1A 1AA" },
  NL: { label: "Postal code", pattern: /^\d{4} ?[A-Z]{2}$/i, example: "1012 AB" },
  PL: { label: "Postal code", pattern: /^\d{2}-\d{3}$/, example: "00-950" },
  PT: { label: "Postal code", pattern: /^\d{4}-\d{3}$/, example: "1100-148" },
  CZ: { label: "Postal code", pattern: /^\d{3} ?\d{2}$/, example: "110 00" },
  SK: { label: "Postal code", pattern: /^\d{3} ?\d{2}$/, example: "811 01" },
  SE: { label: "Postal code", pattern: /^\d{3} ?\d{2}$/, example: "111 22" },
  GR: { label: "Postal code", pattern: /^\d{3} ?\d{2}$/, example: "105 57" },
  JP: { label: "Postal code", pattern: /^\d{3}-?\d{4}$/, example: "100-0001" },
  BR: { label: "CEP", pattern: /^\d{5}-?\d{3}$/, example: "01001-000" },
  IN: { label: "PIN code", pattern: /^\d{6}$/, example: "110001" },
  RO: digits(6, "010011"),
  CN: digits(6, "100000"),
  RU: digits(6, "101000"),
  DE: digits(5, "10115"),
  FR: digits(5, "75001"),
  IT: digits(5, "00184"),
  ES: digits(5, "28001"),
  FI: digits(5, "00100"),
  EE: digits(5, "10111"),
  HR: digits(5, "10000"),
  MX: digits(5, "06000"),
  TR: digits(5, "06100"),
  KR: digits(5, "03187"),
  UA: digits(5, "01001"),
  AT: digits(4, "1010"),
  BE: digits(4, "1000"),
  BG: digits(4, "1000"),
  CH: digits(4, "8001"),
  DK: digits(4, "1050"),
  HU: digits(4, "1051"),
  LU: digits(4, "1009"),
  NO: digits(4, "0150"),
  SI: digits(4, "1000"),
  AU: digits(4, "2000"),
  NZ: digits(4, "6011"),
  ZA: digits(4, "0002"),
  CY: digits(4, "1010"),
  MD: { label: "Postal code", pattern: /^(MD-?)?\d{4}$/i, example: "MD-2001" },
};

// Countries without postal codes (or where nobody uses them on a parcel).
const NO_POSTAL_CODES = new Set(
  "AE AG AO AW BF BI BJ BO BS BW BZ CD CF CG CI CK CM DJ DM ER FJ GA GD GH GM GQ GY HK JM KI KM KN LC ML MO MR MW NR NU QA RW SB SC SL SR ST TD TG TK TL TO TT TV UG VU YE ZW".split(" "),
);

// Where the region line is part of every address, and what it is called there.
const REGION: Record<string, string> = {
  US: "State",
  CA: "Province",
  AU: "State or territory",
  BR: "State",
  MX: "State",
  IN: "State",
  JP: "Prefecture",
  CN: "Province",
  IE: "County",
  RO: "County",
};

export function addressFormat(code: string | null | undefined): AddressFormat {
  const country = (code ?? "").toUpperCase();
  const postal = POSTAL[country];
  return {
    region: REGION[country] ? { label: REGION[country], required: true } : null,
    postal: NO_POSTAL_CODES.has(country)
      ? null
      : postal
        ? { label: postal.label, required: true, pattern: postal.pattern, example: postal.example }
        : { label: country === "IE" ? "Eircode" : "Postal code", required: false, pattern: null, example: null },
    cityFirst: ["US", "CA", "AU"].includes(country),
  };
}

// An address as the lines on a parcel label, the country last. Takes Stripe's field names
// (state, postal_code), which is also how orders store the address.
export function addressLabelLines(address: {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  state?: string | null;
  postal_code?: string | null;
  country?: string | null;
}): string[] {
  const { cityFirst } = addressFormat(address.country);
  const city = address.city?.trim() ?? "";
  const region = address.state?.trim() ?? "";
  const postal = address.postal_code?.trim() ?? "";
  // Bucharest is both the town and its region: written once.
  const sameAsCity = region.localeCompare(city, "en", { sensitivity: "base" }) === 0;
  const lines = [address.line1, address.line2];
  if (cityFirst) lines.push([city, [region, postal].filter(Boolean).join(" ")].filter(Boolean).join(", "));
  else lines.push([postal, city].filter(Boolean).join(" "), sameAsCity ? "" : region);
  lines.push(countryName(address.country));
  return lines.filter((line): line is string => Boolean(line && line.trim()));
}

// ---------- delivery zones ----------

// Parcels to these countries cross no customs border on the way from the warehouse (the European
// Union). Anywhere else, the country may charge import tax or duty when the parcel arrives.
const EU = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE".split(" "));
export function crossesCustoms(country: string | null | undefined): boolean {
  return !EU.has((country ?? "").toUpperCase());
}

// The shop's own country gets the fastest delivery; then Europe; then everywhere else.
export type DeliveryZone = "home" | Zone;

export function deliveryZoneOf(code: string | null | undefined): DeliveryZone {
  const country = findCountry(code);
  if (!country) return "world";
  if (country.code === SHOP_COUNTRY) return "home";
  return country.zone;
}
