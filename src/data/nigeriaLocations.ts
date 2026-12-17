import { DELTA_CITIES } from './deltaCities';

export const ACTIVE_NIGERIAN_STATES = [
  'Delta State',
  'Lagos State',
  'Abuja (FCT)',
  'Rivers State',
  'Edo State',
  'Ogun State',
  'Oyo State',
  'Osun State',
  'Ondo State',
  'Akwa Ibom State',
  'Bayelsa State',
  'Cross River State',
  'Anambra State',
  'Enugu State',
  'Imo State',
  'Abia State',
  'Nasarawa State',
  'Kwara State',
  'Niger State',
  'Plateau State',
  'Kaduna State',
  'Kano State',
] as const;

export const STATE_CITIES_MAP: Record<string, string[]> = {
  'Delta State': DELTA_CITIES,
  'Lagos State': [
    'Lekki',
    'Ikeja',
    'Victoria Island',
    'Ikoyi',
    'Yaba',
    'Surulere',
    'Ajah',
    'Gbagada',
    'Magodo',
    'Maryland',
    'Ogba',
    'Ojodu Berger',
    'Sangotedo',
    'Festac Town',
    'Amuwo Odofin',
    'Ikorodu',
    'Isolo',
    'Oshodi',
    'Alimosho',
    'Ikotun',
    'Egbeda',
    'Ipaja',
    'Agege',
    'Apapa',
    'Badagry',
    'Epe',
  ],
  'Abuja (FCT)': [
    'Wuse',
    'Maitama',
    'Gwarinpa',
    'Garki',
    'Asokoro',
    'Jabi',
    'Utako',
    'Gudu',
    'Apo',
    'Lokogoma',
    'Lugbe',
    'Kubwa',
    'Life Camp',
    'Katampe',
    'Jahi',
    'Mabushi',
    'Karu',
    'Nyanya',
    'Kuje',
    'Bwari',
    'Gwagwalada',
  ],
  'Rivers State': [
    'Port Harcourt',
    'GRA Phase 1–3 (PH)',
    'Woji',
    'Trans-Amadi',
    'Rumuokoro',
    'Rumuola',
    'Choba',
    'Eliozu',
    'Eneka',
    'Rukpokwu',
    'Ada George',
    'Peter Odili Road',
    'Eleme',
    'Oyigbo',
    'Bonny Island',
  ],
  'Edo State': [
    'Benin City',
    'GRA (Benin)',
    'Ugbowo',
    'Sapele Road',
    'Airport Road (Benin)',
    'Akpakpava',
    'Ring Road (Benin)',
    'Ekehuan Road',
    'Uselu',
    'Aduwawa',
    'Ekpoma',
    'Auchi',
  ],
  'Ogun State': [
    'Abeokuta',
    'Mowe',
    'Ibafo',
    'Arepo',
    'Magboro',
    'Sango Ota',
    'Ota',
    'Sagamu',
    'Ijebu-Ode',
    'Ilaro',
    'Agbara',
    'Redemption Camp / Shimawa',
  ],
  'Oyo State': [
    'Ibadan',
    'Bodija',
    'Akobo',
    'Oluyole Estate',
    'Ring Road (Ibadan)',
    'Jericho',
    'Challenge',
    'Dugbe',
    'Agodi GRA',
    'Moniya',
    'Apata',
    'Ogbomoso',
    'Oyo Town',
  ],
  'Osun State': [
    'Osogbo',
    'Ile-Ife',
    'Ilesa',
    'Ede',
    'Ikirun',
    'Iwo',
  ],
  'Ondo State': [
    'Akure',
    'Alagbaka (Akure)',
    'Ondo Town',
    'Owo',
    'Ikare-Akoko',
    'Ore',
  ],
  'Akwa Ibom State': [
    'Uyo',
    'Ewet Housing Estate',
    'Shelter Afrique',
    'Osongama',
    'Eket',
    'Ikot Ekpene',
    'Oron',
  ],
  'Bayelsa State': [
    'Yenagoa',
    'Opolo',
    'Kpansia',
    'Biogbolo',
    'Okaka',
    'Amarata',
    'Amassoma',
  ],
  'Cross River State': [
    'Calabar',
    'State Housing (Calabar)',
    'Marian Road',
    'Satellite Town (Calabar)',
    '8 Miles (Calabar)',
    'Ikom',
    'Ogoja',
  ],
  'Anambra State': [
    'Awka',
    'Onitsha',
    'GRA Onitsha',
    'Nnewi',
    'Ekwulobia',
    'Obosi',
    'Nkpor',
  ],
  'Enugu State': [
    'Enugu',
    'Independence Layout',
    'New Haven',
    'GRA Enugu',
    'Trans-Ekulu',
    'Achara Layout',
    'Abakpa Nike',
    'Nsukka',
  ],
  'Imo State': [
    'Owerri',
    'New Owerri',
    'World Bank (Owerri)',
    'Ikenegbu',
    'Aladinma',
    'Orji',
    'Orlu',
    'Okigwe',
  ],
  'Abia State': [
    'Umuahia',
    'Aba',
    'GRA Aba',
    'Ogbor Hill',
    'Ohafia',
  ],
  'Nasarawa State': [
    'Mararaba',
    'Karu (Nasarawa)',
    'Masaka',
    'New Nyanya',
    'Keffi',
    'Lafia',
    'Akwanga',
  ],
  'Kwara State': [
    'Ilorin',
    'GRA Ilorin',
    'Tanke',
    'Fate',
    'Adewole',
    'Offa',
  ],
  'Niger State': [
    'Minna',
    'Suleja',
    'Madalla',
    'Bosso',
    'Tunga',
    'Bida',
    'Kontagora',
  ],
  'Plateau State': [
    'Jos',
    'Rayfield',
    'Bukuru',
    'Lamingo',
    'Tudun Wada (Jos)',
  ],
  'Kaduna State': [
    'Kaduna',
    'Barnawa',
    'Malali',
    'Ungwan Rimi',
    'Sabon Tasha',
    'Gonin Gora',
    'Zaria',
    'Kafanchan',
  ],
  'Kano State': [
    'Kano',
    'Nassarawa GRA (Kano)',
    'Sabon Gari (Kano)',
    'Tarauni',
    'Hotoro',
    'Bompai',
  ],
};

export function getCitiesForState(state: string): string[] {
  if (!state || state === 'All States') {
    const seen = new Set<string>();
    const combined: string[] = [];
    for (const s of ACTIVE_NIGERIAN_STATES) {
      const list = STATE_CITIES_MAP[s] || [];
      for (const c of list.slice(0, s === 'Delta State' ? 12 : 6)) {
        if (!seen.has(c)) {
          seen.add(c);
          combined.push(c);
        }
      }
    }
    return combined;
  }

  if (STATE_CITIES_MAP[state]) {
    return STATE_CITIES_MAP[state];
  }

  const normalized = state.toLowerCase().replace(/state|\(.*?\)/gi, '').trim();
  const matchedKey = Object.keys(STATE_CITIES_MAP).find((k) =>
    k.toLowerCase().includes(normalized)
  );
  return matchedKey ? STATE_CITIES_MAP[matchedKey] : DELTA_CITIES;
}

export function getCityOptionsForState(state: string) {
  const cities = getCitiesForState(state);
  const stateLabel = !state || state === 'All States' ? 'Nigeria' : state;
  return cities.map((c) => ({
    value: c,
    label: c,
    subtitle: `${stateLabel} residential hub`,
  }));
}

/**
 * Compares two Nigerian state names (e.g. "Delta State" vs "Delta", "Abuja (FCT)" vs "Abuja").
 * Returns true if either side is empty or "All States".
 */
export function statesMatch(stateA?: string, stateB?: string): boolean {
  const norm = (s?: string) =>
    String(s || '')
      .toLowerCase()
      .replace(/state|\(.*?\)/gi, '')
      .trim();
  const a = norm(stateA);
  const b = norm(stateB);
  if (!a || !b || a === 'all' || b === 'all' || a === 'all active' || b === 'all active') {
    return true;
  }
  return a === b || a.includes(b) || b.includes(a);
}
