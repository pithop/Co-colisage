export interface CountryDialEntry {
  iso: string;
  name: string;
  dialCode: string;
  placeholder: string;
  minDigits: number;
  maxDigits: number;
}

export const DEFAULT_COUNTRY_ISO = "FR";

export const COUNTRIES: CountryDialEntry[] = [
  // Priority diaspora & European corridors
  { iso: "FR", name: "France", dialCode: "+33", placeholder: "6 12 34 56 78", minDigits: 9, maxDigits: 9 },
  { iso: "DZ", name: "Algérie", dialCode: "+213", placeholder: "5 51 23 45 67", minDigits: 9, maxDigits: 9 },
  { iso: "MA", name: "Maroc", dialCode: "+212", placeholder: "6 12 34 56 78", minDigits: 9, maxDigits: 9 },
  { iso: "TN", name: "Tunisie", dialCode: "+216", placeholder: "20 123 456", minDigits: 8, maxDigits: 8 },
  { iso: "BE", name: "Belgique", dialCode: "+32", placeholder: "470 12 34 56", minDigits: 8, maxDigits: 9 },
  { iso: "CH", name: "Suisse", dialCode: "+41", placeholder: "79 123 45 67", minDigits: 9, maxDigits: 9 },
  { iso: "CA", name: "Canada", dialCode: "+1", placeholder: "514 555 0199", minDigits: 10, maxDigits: 10 },
  { iso: "US", name: "États-Unis", dialCode: "+1", placeholder: "212 555 0199", minDigits: 10, maxDigits: 10 },
  { iso: "GB", name: "Royaume-Uni", dialCode: "+44", placeholder: "7700 900077", minDigits: 10, maxDigits: 10 },
  { iso: "DE", name: "Allemagne", dialCode: "+49", placeholder: "151 23456789", minDigits: 10, maxDigits: 11 },
  { iso: "ES", name: "Espagne", dialCode: "+34", placeholder: "612 34 56 78", minDigits: 9, maxDigits: 9 },
  { iso: "IT", name: "Italie", dialCode: "+39", placeholder: "312 345 6789", minDigits: 9, maxDigits: 10 },
  { iso: "PT", name: "Portugal", dialCode: "+351", placeholder: "912 345 678", minDigits: 9, maxDigits: 9 },
  { iso: "NL", name: "Pays-Bas", dialCode: "+31", placeholder: "6 12345678", minDigits: 9, maxDigits: 9 },
  { iso: "AE", name: "Émirats arabes unis", dialCode: "+971", placeholder: "50 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "SA", name: "Arabie saoudite", dialCode: "+966", placeholder: "50 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "SN", name: "Sénégal", dialCode: "+221", placeholder: "77 123 45 67", minDigits: 9, maxDigits: 9 },
  { iso: "CI", name: "Côte d’Ivoire", dialCode: "+225", placeholder: "07 12 34 56 78", minDigits: 10, maxDigits: 10 },
  { iso: "CM", name: "Cameroun", dialCode: "+237", placeholder: "6 71 23 45 67", minDigits: 9, maxDigits: 9 },
  { iso: "TR", name: "Turquie", dialCode: "+90", placeholder: "532 123 45 67", minDigits: 10, maxDigits: 10 },

  // Additional international destinations
  { iso: "LU", name: "Luxembourg", dialCode: "+352", placeholder: "621 123 456", minDigits: 8, maxDigits: 9 },
  { iso: "AT", name: "Autriche", dialCode: "+43", placeholder: "664 1234567", minDigits: 10, maxDigits: 11 },
  { iso: "IE", name: "Irlande", dialCode: "+353", placeholder: "85 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "SE", name: "Suède", dialCode: "+46", placeholder: "70 123 45 67", minDigits: 9, maxDigits: 9 },
  { iso: "NO", name: "Norvège", dialCode: "+47", placeholder: "412 34 567", minDigits: 8, maxDigits: 8 },
  { iso: "DK", name: "Danemark", dialCode: "+45", placeholder: "20 12 34 56", minDigits: 8, maxDigits: 8 },
  { iso: "FI", name: "Finlande", dialCode: "+358", placeholder: "40 1234567", minDigits: 9, maxDigits: 10 },
  { iso: "PL", name: "Pologne", dialCode: "+48", placeholder: "512 345 678", minDigits: 9, maxDigits: 9 },
  { iso: "GR", name: "Grèce", dialCode: "+30", placeholder: "691 234 5678", minDigits: 10, maxDigits: 10 },
  { iso: "CZ", name: "Tchéquie", dialCode: "+420", placeholder: "601 123 456", minDigits: 9, maxDigits: 9 },
  { iso: "RO", name: "Roumanie", dialCode: "+40", placeholder: "712 345 678", minDigits: 9, maxDigits: 9 },
  { iso: "HU", name: "Hongrie", dialCode: "+36", placeholder: "20 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "EG", name: "Égypte", dialCode: "+20", placeholder: "100 123 4567", minDigits: 10, maxDigits: 10 },
  { iso: "QA", name: "Qatar", dialCode: "+974", placeholder: "3312 3456", minDigits: 8, maxDigits: 8 },
  { iso: "KW", name: "Koweït", dialCode: "+965", placeholder: "5012 3456", minDigits: 8, maxDigits: 8 },
  { iso: "BH", name: "Bahreïn", dialCode: "+973", placeholder: "3612 3456", minDigits: 8, maxDigits: 8 },
  { iso: "OM", name: "Oman", dialCode: "+968", placeholder: "9212 3456", minDigits: 8, maxDigits: 8 },
  { iso: "JO", name: "Jordanie", dialCode: "+962", placeholder: "7 9012 3456", minDigits: 9, maxDigits: 9 },
  { iso: "LB", name: "Liban", dialCode: "+961", placeholder: "71 123 456", minDigits: 7, maxDigits: 8 },
  { iso: "ML", name: "Mali", dialCode: "+223", placeholder: "70 12 34 56", minDigits: 8, maxDigits: 8 },
  { iso: "BF", name: "Burkina Faso", dialCode: "+226", placeholder: "70 12 34 56", minDigits: 8, maxDigits: 8 },
  { iso: "BJ", name: "Bénin", dialCode: "+229", placeholder: "90 12 34 56", minDigits: 8, maxDigits: 10 },
  { iso: "TG", name: "Togo", dialCode: "+228", placeholder: "90 12 34 56", minDigits: 8, maxDigits: 8 },
  { iso: "GA", name: "Gabon", dialCode: "+241", placeholder: "06 12 34 56", minDigits: 8, maxDigits: 9 },
  { iso: "CG", name: "Congo", dialCode: "+242", placeholder: "06 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "CD", name: "RD Congo", dialCode: "+243", placeholder: "81 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "MG", name: "Madagascar", dialCode: "+261", placeholder: "32 12 345 67", minDigits: 9, maxDigits: 9 },
  { iso: "MU", name: "Maurice", dialCode: "+230", placeholder: "5251 2345", minDigits: 8, maxDigits: 8 },
  { iso: "NG", name: "Nigeria", dialCode: "+234", placeholder: "802 123 4567", minDigits: 10, maxDigits: 10 },
  { iso: "GH", name: "Ghana", dialCode: "+233", placeholder: "24 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "KE", name: "Kenya", dialCode: "+254", placeholder: "712 345678", minDigits: 9, maxDigits: 9 },
  { iso: "ZA", name: "Afrique du Sud", dialCode: "+27", placeholder: "71 123 4567", minDigits: 9, maxDigits: 9 },
  { iso: "BR", name: "Brésil", dialCode: "+55", placeholder: "11 91234 5678", minDigits: 10, maxDigits: 11 },
  { iso: "MX", name: "Mexique", dialCode: "+52", placeholder: "55 1234 5678", minDigits: 10, maxDigits: 10 },
  { iso: "JP", name: "Japon", dialCode: "+81", placeholder: "90 1234 5678", minDigits: 10, maxDigits: 10 },
  { iso: "KR", name: "Corée du Sud", dialCode: "+82", placeholder: "10 1234 5678", minDigits: 9, maxDigits: 10 },
  { iso: "CN", name: "Chine", dialCode: "+86", placeholder: "138 0013 8000", minDigits: 11, maxDigits: 11 },
  { iso: "IN", name: "Inde", dialCode: "+91", placeholder: "98765 43210", minDigits: 10, maxDigits: 10 },
  { iso: "AU", name: "Australie", dialCode: "+61", placeholder: "412 345 678", minDigits: 9, maxDigits: 9 },
  { iso: "SG", name: "Singapour", dialCode: "+65", placeholder: "8123 4567", minDigits: 8, maxDigits: 8 },
];

export function findCountryByIso(iso: string): CountryDialEntry | undefined {
  const normalized = iso.trim().toUpperCase();
  return COUNTRIES.find((country) => country.iso === normalized);
}

export function findCountryByDialCode(
  input: string,
): CountryDialEntry | undefined {
  const trimmed = input.trim();
  if (!trimmed) return undefined;

  const normalized = trimmed.startsWith("+") ? trimmed : `+${trimmed}`;
  // Sort by dialCode length descending so longer codes (e.g. +213) match before shorter prefixes
  const sorted = [...COUNTRIES].sort(
    (a, b) => b.dialCode.length - a.dialCode.length,
  );
  return sorted.find((country) => normalized.startsWith(country.dialCode));
}

export function formatE164(dialCode: string, localDigits: string): string {
  const codeDigits = dialCode.replace(/\D/g, "");
  const cleanedLocal = localDigits.replace(/\D/g, "").replace(/^0+/, "");
  if (!codeDigits || !cleanedLocal) return "";
  return `+${codeDigits}${cleanedLocal}`;
}
