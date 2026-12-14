import type { EraId } from './eras';

/**
 * Playable historical empires.
 *
 * Every player is one empire for the whole match, starting in the Paleolithic.
 * Before `identityEra`, the empire's tree is drawn from the earlier peoples of
 * its region; from `identityEra` on, the empire's own identity takes over.
 *
 * Draft roster of 50, chosen for historical dominance (territory, influence,
 * duration) and spread across regions and periods. Dates are approximate and
 * historians date several of these differently.
 */

export const EMPIRE_REGIONS = [
  'Near East & Mediterranean',
  'Africa',
  'South Asia',
  'East Asia',
  'Southeast Asia',
  'Central Asian steppe',
  'Islamic world',
  'Europe',
  'Americas',
] as const;

export type EmpireRegion = (typeof EMPIRE_REGIONS)[number];

export interface EmpireDef {
  id: string;
  name: string;
  region: EmpireRegion;
  /** Homeland, as a present-day geographic description. */
  homeland: string;
  /** Approximate span of the historical empire. */
  period: string;
  /** Game era in which the empire's own identity begins. */
  identityEra: EraId;
  /** Approximate location of the empire's historic capital; sets its home region on the globe. */
  capital: { lat: number; lon: number };
}

export const EMPIRES = [
  // ---------------------------------------------------- Near East & Mediterranean
  { id: 'akkadian', name: 'Akkadian Empire', region: 'Near East & Mediterranean', homeland: 'Mesopotamia (Iraq)', period: 'c. 2334–2154 BCE', identityEra: 'bronze', capital: { lat: 33.1, lon: 44.1 } },
  { id: 'egyptian', name: 'Egyptian Empire (New Kingdom)', region: 'Near East & Mediterranean', homeland: 'Nile valley (Egypt)', period: 'c. 1550–1070 BCE', identityEra: 'bronze', capital: { lat: 25.7, lon: 32.6 } },
  { id: 'hittite', name: 'Hittite Empire', region: 'Near East & Mediterranean', homeland: 'Anatolia (Turkey)', period: 'c. 1650–1180 BCE', identityEra: 'bronze', capital: { lat: 40.0, lon: 34.6 } },
  { id: 'babylonian', name: 'Babylonian Empire', region: 'Near East & Mediterranean', homeland: 'Mesopotamia (Iraq)', period: 'c. 1894–539 BCE (two main periods)', identityEra: 'bronze', capital: { lat: 32.5, lon: 44.4 } },
  { id: 'neoAssyrian', name: 'Neo-Assyrian Empire', region: 'Near East & Mediterranean', homeland: 'Northern Mesopotamia (Iraq)', period: '911–609 BCE', identityEra: 'iron', capital: { lat: 36.4, lon: 43.2 } },
  { id: 'achaemenid', name: 'Achaemenid Persian Empire', region: 'Near East & Mediterranean', homeland: 'Persia (Iran)', period: '550–330 BCE', identityEra: 'iron', capital: { lat: 29.9, lon: 52.9 } },
  { id: 'carthaginian', name: 'Carthaginian Empire', region: 'Near East & Mediterranean', homeland: 'North Africa (Tunisia)', period: 'c. 650–146 BCE', identityEra: 'iron', capital: { lat: 36.85, lon: 10.3 } },
  { id: 'macedonian', name: 'Macedonian Empire', region: 'Near East & Mediterranean', homeland: 'Macedonia (northern Greece)', period: '336–323 BCE (under Alexander)', identityEra: 'classical', capital: { lat: 40.8, lon: 22.5 } },
  { id: 'roman', name: 'Roman Empire', region: 'Near East & Mediterranean', homeland: 'Italy', period: '27 BCE–476 CE (Republic from 509 BCE)', identityEra: 'iron', capital: { lat: 41.9, lon: 12.5 } },
  { id: 'sasanian', name: 'Sasanian Empire', region: 'Near East & Mediterranean', homeland: 'Persia (Iran)', period: '224–651', identityEra: 'classical', capital: { lat: 33.1, lon: 44.6 } },
  { id: 'byzantine', name: 'Byzantine Empire', region: 'Near East & Mediterranean', homeland: 'Anatolia and the Balkans', period: '330–1453', identityEra: 'classical', capital: { lat: 41.0, lon: 29.0 } },

  // ---------------------------------------------------- Africa
  { id: 'kush', name: 'Kingdom of Kush', region: 'Africa', homeland: 'Nubia (Sudan)', period: 'c. 1070 BCE–350 CE', identityEra: 'iron', capital: { lat: 16.9, lon: 33.7 } },
  { id: 'aksumite', name: 'Aksumite Empire', region: 'Africa', homeland: 'Ethiopia and Eritrea', period: 'c. 100–940', identityEra: 'classical', capital: { lat: 14.1, lon: 38.7 } },
  { id: 'ghana', name: 'Ghana Empire', region: 'Africa', homeland: 'West Africa (Mauritania and Mali)', period: 'c. 300–1200', identityEra: 'classical', capital: { lat: 15.8, lon: -8.0 } },
  { id: 'mali', name: 'Mali Empire', region: 'Africa', homeland: 'West Africa (Mali)', period: 'c. 1235–1670', identityEra: 'medieval', capital: { lat: 11.4, lon: -8.4 } },
  { id: 'songhai', name: 'Songhai Empire', region: 'Africa', homeland: 'West Africa (Niger River)', period: 'c. 1464–1591', identityEra: 'medieval', capital: { lat: 16.3, lon: -0.04 } },
  { id: 'ethiopian', name: 'Ethiopian Empire', region: 'Africa', homeland: 'Ethiopian Highlands', period: '1270–1974', identityEra: 'medieval', capital: { lat: 12.6, lon: 37.5 } },

  // ---------------------------------------------------- South Asia
  { id: 'maurya', name: 'Maurya Empire', region: 'South Asia', homeland: 'Ganges plain (India)', period: 'c. 322–185 BCE', identityEra: 'classical', capital: { lat: 25.6, lon: 85.1 } },
  { id: 'gupta', name: 'Gupta Empire', region: 'South Asia', homeland: 'Northern India', period: 'c. 320–550', identityEra: 'classical', capital: { lat: 25.6, lon: 85.1 } },
  { id: 'chola', name: 'Chola Empire', region: 'South Asia', homeland: 'Southern India (Tamil Nadu)', period: '848–1279', identityEra: 'medieval', capital: { lat: 10.8, lon: 79.1 } },
  { id: 'vijayanagara', name: 'Vijayanagara Empire', region: 'South Asia', homeland: 'Southern India (Deccan)', period: '1336–1646', identityEra: 'medieval', capital: { lat: 15.3, lon: 76.5 } },
  { id: 'mughal', name: 'Mughal Empire', region: 'South Asia', homeland: 'Northern India', period: '1526–1857', identityEra: 'earlyModern', capital: { lat: 28.6, lon: 77.2 } },
  { id: 'maratha', name: 'Maratha Empire', region: 'South Asia', homeland: 'Western India (Maharashtra)', period: '1674–1818', identityEra: 'earlyModern', capital: { lat: 18.5, lon: 73.9 } },

  // ---------------------------------------------------- East Asia
  { id: 'han', name: 'Han Dynasty', region: 'East Asia', homeland: 'China', period: '202 BCE–220 CE', identityEra: 'classical', capital: { lat: 34.3, lon: 108.9 } },
  { id: 'tang', name: 'Tang Dynasty', region: 'East Asia', homeland: 'China', period: '618–907', identityEra: 'medieval', capital: { lat: 34.3, lon: 108.9 } },
  { id: 'song', name: 'Song Dynasty', region: 'East Asia', homeland: 'China', period: '960–1279', identityEra: 'medieval', capital: { lat: 34.8, lon: 114.3 } },
  { id: 'ming', name: 'Ming Dynasty', region: 'East Asia', homeland: 'China', period: '1368–1644', identityEra: 'medieval', capital: { lat: 39.9, lon: 116.4 } },
  { id: 'qing', name: 'Qing Dynasty', region: 'East Asia', homeland: 'China and Manchuria', period: '1644–1912', identityEra: 'earlyModern', capital: { lat: 39.9, lon: 116.4 } },
  { id: 'japan', name: 'Empire of Japan', region: 'East Asia', homeland: 'Japan', period: '1868–1947', identityEra: 'industrial', capital: { lat: 35.7, lon: 139.7 } },

  // ---------------------------------------------------- Southeast Asia
  { id: 'khmer', name: 'Khmer Empire', region: 'Southeast Asia', homeland: 'Cambodia', period: '802–1431', identityEra: 'medieval', capital: { lat: 13.4, lon: 103.9 } },
  { id: 'srivijaya', name: 'Srivijaya', region: 'Southeast Asia', homeland: 'Sumatra (Indonesia)', period: 'c. 650–1275', identityEra: 'medieval', capital: { lat: -3.0, lon: 104.8 } },
  { id: 'majapahit', name: 'Majapahit Empire', region: 'Southeast Asia', homeland: 'Java (Indonesia)', period: '1293–c. 1527', identityEra: 'medieval', capital: { lat: -7.6, lon: 112.4 } },

  // ---------------------------------------------------- Central Asian steppe
  { id: 'gokturk', name: 'Göktürk Khaganate', region: 'Central Asian steppe', homeland: 'Mongolia and Central Asia', period: '552–744', identityEra: 'medieval', capital: { lat: 47.5, lon: 102.0 } },
  { id: 'mongol', name: 'Mongol Empire', region: 'Central Asian steppe', homeland: 'Mongolia', period: '1206–1368', identityEra: 'medieval', capital: { lat: 47.2, lon: 102.8 } },
  { id: 'timurid', name: 'Timurid Empire', region: 'Central Asian steppe', homeland: 'Central Asia (Uzbekistan)', period: '1370–1507', identityEra: 'medieval', capital: { lat: 39.65, lon: 66.96 } },

  // ---------------------------------------------------- Islamic world
  { id: 'umayyad', name: 'Umayyad Caliphate', region: 'Islamic world', homeland: 'Syria', period: '661–750', identityEra: 'medieval', capital: { lat: 33.5, lon: 36.3 } },
  { id: 'abbasid', name: 'Abbasid Caliphate', region: 'Islamic world', homeland: 'Mesopotamia (Iraq)', period: '750–1258', identityEra: 'medieval', capital: { lat: 33.3, lon: 44.4 } },
  { id: 'seljuk', name: 'Seljuk Empire', region: 'Islamic world', homeland: 'Persia and Anatolia', period: '1037–1194', identityEra: 'medieval', capital: { lat: 32.65, lon: 51.7 } },
  { id: 'ottoman', name: 'Ottoman Empire', region: 'Islamic world', homeland: 'Anatolia (Turkey)', period: 'c. 1299–1922', identityEra: 'medieval', capital: { lat: 41.0, lon: 29.0 } },
  { id: 'safavid', name: 'Safavid Empire', region: 'Islamic world', homeland: 'Persia (Iran)', period: '1501–1736', identityEra: 'earlyModern', capital: { lat: 32.65, lon: 51.7 } },

  // ---------------------------------------------------- Europe
  { id: 'holyRoman', name: 'Holy Roman Empire', region: 'Europe', homeland: 'Central Europe (Germany)', period: '800/962–1806', identityEra: 'medieval', capital: { lat: 50.8, lon: 6.1 } },
  { id: 'portuguese', name: 'Portuguese Empire', region: 'Europe', homeland: 'Portugal', period: '1415–1999', identityEra: 'medieval', capital: { lat: 38.7, lon: -9.1 } },
  { id: 'spanish', name: 'Spanish Empire', region: 'Europe', homeland: 'Spain', period: '1492–1976', identityEra: 'earlyModern', capital: { lat: 40.4, lon: -3.7 } },
  { id: 'british', name: 'British Empire', region: 'Europe', homeland: 'Britain', period: 'late 1500s–1997', identityEra: 'earlyModern', capital: { lat: 51.5, lon: -0.1 } },
  { id: 'french', name: 'French Empire', region: 'Europe', homeland: 'France', period: '1534–1980 (colonial); 1804–1815 (Napoleonic)', identityEra: 'earlyModern', capital: { lat: 48.9, lon: 2.35 } },
  { id: 'dutch', name: 'Dutch Empire', region: 'Europe', homeland: 'Netherlands', period: '1602–1975', identityEra: 'earlyModern', capital: { lat: 52.4, lon: 4.9 } },
  { id: 'habsburg', name: 'Habsburg Monarchy (Austria)', region: 'Europe', homeland: 'Austria and Central Europe', period: '1526–1918', identityEra: 'earlyModern', capital: { lat: 48.2, lon: 16.4 } },
  { id: 'russian', name: 'Russian Empire', region: 'Europe', homeland: 'Russia', period: '1721–1917', identityEra: 'earlyModern', capital: { lat: 59.9, lon: 30.3 } },

  // ---------------------------------------------------- Americas
  { id: 'aztec', name: 'Aztec Empire', region: 'Americas', homeland: 'Valley of Mexico', period: '1428–1521', identityEra: 'medieval', capital: { lat: 19.4, lon: -99.1 } },
  { id: 'inca', name: 'Inca Empire', region: 'Americas', homeland: 'Andes (Peru)', period: '1438–1533', identityEra: 'medieval', capital: { lat: -13.5, lon: -72.0 } },
] as const satisfies readonly EmpireDef[];

export type EmpireId = (typeof EMPIRES)[number]['id'];

export function getEmpire(id: EmpireId): EmpireDef {
  const empire = EMPIRES.find((e) => e.id === id);
  if (!empire) throw new Error(`Unknown empire: ${id}`);
  return empire;
}
