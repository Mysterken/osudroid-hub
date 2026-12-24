import { m } from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

export interface Country {
	code: string;
	name: string;
}

const COUNTRY_CODES: readonly string[] = [
	'AU',
	'FR',
	'DE',
	'ID',
	'MY',
	'SG',
	'KR',
	'SE',
	'GB',
	'US',
	'DZ',
	'AR',
	'AT',
	'AZ',
	'BH',
	'BD',
	'BB',
	'BY',
	'BE',
	'BT',
	'BW',
	'BR',
	'BN',
	'BG',
	'KH',
	'CA',
	'CL',
	'CN',
	'CO',
	'CR',
	'CI',
	'HR',
	'CU',
	'CW',
	'CY',
	'CZ',
	'DK',
	'DJ',
	'EC',
	'EG',
	'SV',
	'EE',
	'ET',
	'FJ',
	'FI',
	'GA',
	'GH',
	'GR',
	'GU',
	'HN',
	'HK',
	'HU',
	'IS',
	'IN',
	'IR',
	'IQ',
	'IE',
	'IL',
	'IT',
	'JM',
	'JP',
	'JO',
	'KE',
	'XK',
	'KW',
	'LV',
	'LI',
	'LT',
	'LU',
	'MG',
	'MV',
	'MT',
	'MU',
	'MX',
	'MC',
	'MN',
	'MA',
	'MM',
	'NP',
	'NL',
	'NC',
	'NZ',
	'NG',
	'MK',
	'NO',
	'OM',
	'PK',
	'PA',
	'PG',
	'PY',
	'PE',
	'PH',
	'PL',
	'PT',
	'QA',
	'RO',
	'RU',
	'SA',
	'SN',
	'SL',
	'SK',
	'SI',
	'ZA',
	'ES',
	'LK',
	'SD',
	'CH',
	'SY',
	'TW',
	'TZ',
	'TH',
	'TG',
	'TT',
	'TN',
	'TR',
	'UA',
	'AE',
	'UY',
	'VE',
	'VN',
	'ZW'
];

export const ALL_COUNTRIES_CODE = 'all';

export function getCountryName(code: string, locale: string = getLocale()): string {
	try {
		return new Intl.DisplayNames([locale], { type: 'region' }).of(code) || m.unknown_country();
	} catch {
		return m.unknown_country();
	}
}

/**
 * Returns the list of countries available in the leaderboard filter,
 * sorted alphabetically by display name, with a leading "All" entry.
 */
export function getLeaderboardCountries(locale: string = getLocale()): Country[] {
	const named = COUNTRY_CODES.map((code) => ({ code, name: getCountryName(code, locale) }));
	named.sort((a, b) => a.name.localeCompare(b.name, locale));
	return [{ code: ALL_COUNTRIES_CODE, name: m.leaderboard_all_countries() }, ...named];
}
