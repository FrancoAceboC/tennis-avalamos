const flags: Record<string, string> = {
  ARG:'🇦🇷', AUS:'🇦🇺', AUT:'🇦🇹', BEL:'🇧🇪', BLR:'🇧🇾', BRA:'🇧🇷', CAN:'🇨🇦', CHI:'🇨🇱', CHN:'🇨🇳', COL:'🇨🇴', CRO:'🇭🇷', CZE:'🇨🇿', DEN:'🇩🇰', EGY:'🇪🇬', ESP:'🇪🇸', FRA:'🇫🇷', GBR:'🇬🇧', GER:'🇩🇪', GRE:'🇬🇷', HKG:'🇭🇰', HUN:'🇭🇺', INA:'🇮🇩', ITA:'🇮🇹', JPN:'🇯🇵', KAZ:'🇰🇿', LAT:'🇱🇻', MEX:'🇲🇽', MON:'🇲🇨', NED:'🇳🇱', NOR:'🇳🇴', PAR:'🇵🇾', PER:'🇵🇪', PHI:'🇵🇭', POL:'🇵🇱', POR:'🇵🇹', ROU:'🇷🇴', RUS:'🇷🇺', SRB:'🇷🇸', SUI:'🇨🇭', SVK:'🇸🇰', THA:'🇹🇭', TUR:'🇹🇷', UKR:'🇺🇦', USA:'🇺🇸', UZB:'🇺🇿'
};

export function flagFor(code: string) {
  return flags[code] ?? '🏳️';
}
