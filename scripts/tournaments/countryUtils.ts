const COUNTRY_NAME_TO_CODE: Record<string, string> = {
	afghanistan: 'AF',
	algeria: 'DZ',
	argentina: 'AR',
	armenia: 'AM',
	australia: 'AU',
	austria: 'AT',
	azerbaijan: 'AZ',
	bahrain: 'BH',
	bangladesh: 'BD',
	belarus: 'BY',
	belgium: 'BE',
	bolivia: 'BO',
	brazil: 'BR',
	brunei: 'BN',
	bulgaria: 'BG',
	cambodia: 'KH',
	canada: 'CA',
	chile: 'CL',
	china: 'CN',
	colombia: 'CO',
	'costa rica': 'CR',
	croatia: 'HR',
	czechia: 'CZ',
	'czech republic': 'CZ',
	denmark: 'DK',
	'dominican republic': 'DO',
	ecuador: 'EC',
	egypt: 'EG',
	estonia: 'EE',
	finland: 'FI',
	france: 'FR',
	georgia: 'GE',
	germany: 'DE',
	greece: 'GR',
	guatemala: 'GT',
	'hong kong': 'HK',
	hongkong: 'HK',
	hungary: 'HU',
	iceland: 'IS',
	india: 'IN',
	indonesia: 'ID',
	indo: 'ID',
	iran: 'IR',
	iraq: 'IQ',
	ireland: 'IE',
	israel: 'IL',
	italy: 'IT',
	italia: 'IT',
	japan: 'JP',
	jordan: 'JO',
	kazakhstan: 'KZ',
	korea: 'KR',
	'south korea': 'KR',
	's.korea': 'KR',
	's. korea': 'KR',
	'republic of korea': 'KR',
	kr: 'KR',
	kuwait: 'KW',
	latvia: 'LV',
	lebanon: 'LB',
	lithuania: 'LT',
	macau: 'MO',
	malaysia: 'MY',
	mexico: 'MX',
	moldova: 'MD',
	mongolia: 'MN',
	morocco: 'MA',
	myanmar: 'MM',
	nepal: 'NP',
	netherlands: 'NL',
	'the netherlands': 'NL',
	'new zealand': 'NZ',
	nigeria: 'NG',
	norway: 'NO',
	oman: 'OM',
	pakistan: 'PK',
	panama: 'PA',
	paraguay: 'PY',
	peru: 'PE',
	perú: 'PE',
	philippines: 'PH',
	philipinese: 'PH',
	philippinese: 'PH',
	poland: 'PL',
	portugal: 'PT',
	'puerto rico': 'PR',
	qatar: 'QA',
	'reunion island': 'RE',
	romania: 'RO',
	russia: 'RU',
	'russia/ukraine': 'RU',
	'russian federation': 'RU',
	'saudi arabia': 'SA',
	serbia: 'RS',
	singapore: 'SG',
	'singapore/s.korea': 'SG',
	slovakia: 'SK',
	slovenia: 'SI',
	'south africa': 'ZA',
	spain: 'ES',
	suriname: 'SR',
	sweden: 'SE',
	switzerland: 'CH',
	taiwan: 'TW',
	thailand: 'TH',
	turkey: 'TR',
	turkiye: 'TR',
	ukraine: 'UA',
	'ukraine/russia': 'UA',
	uae: 'AE',
	'united arab emirates': 'AE',
	uk: 'GB',
	'united kingdom': 'GB',
	england: 'GB',
	us: 'US',
	usa: 'US',
	'united states': 'US',
	'united states of america': 'US',
	uruguay: 'UY',
	uzbekistan: 'UZ',
	venezuela: 'VE',
	vietnam: 'VN',
	'viet nam': 'VN'
};

export function normalizeCountry(raw?: string): { country?: string; countryCode?: string } {
	if (!raw) return {};
	const clean = raw.replace(/\s+/g, ' ').trim();
	if (!clean || clean === '-' || clean.toLowerCase() === 'n/a') return {};

	if (/^[A-Za-z]{2}$/.test(clean)) {
		const code = clean.toUpperCase();
		return { country: code, countryCode: code };
	}

	const lower = clean.toLowerCase();
	if (COUNTRY_NAME_TO_CODE[lower]) {
		return { country: clean, countryCode: COUNTRY_NAME_TO_CODE[lower] };
	}

	// Handle composite labels like "Philippines (PH)" or "flag Indonesia"
	const parenMatch = clean.match(/\(([A-Za-z]{2})\)$/);
	if (parenMatch) {
		return { country: clean, countryCode: parenMatch[1].toUpperCase() };
	}

	for (const [key, code] of Object.entries(COUNTRY_NAME_TO_CODE)) {
		if (key.length > 3 && lower.includes(key)) {
			return { country: clean, countryCode: code };
		}
	}

	return { country: clean };
}
