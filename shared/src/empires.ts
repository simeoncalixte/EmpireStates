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
}

export const EMPIRES = [
  // ---------------------------------------------------- Near East & Mediterranean
  { id: 'akkadian', name: 'Akkadian Empire', region: 'Near East & Mediterranean', homeland: 'Mesopotamia (Iraq)', period: 'c. 2334–2154 BCE', identityEra: 'bronze' },
  { id: 'egyptian', name: 'Egyptian Empire (New Kingdom)', region: 'Near East & Mediterranean', homeland: 'Nile valley (Egypt)', period: 'c. 1550–1070 BCE', identityEra: 'bronze' },
  { id: 'hittite', name: 'Hittite Empire', region: 'Near East & Mediterranean', homeland: 'Anatolia (Turkey)', period: 'c. 1650–1180 BCE', identityEra: 'bronze' },
  { id: 'babylonian', name: 'Babylonian Empire', region: 'Near East & Mediterranean', homeland: 'Mesopotamia (Iraq)', period: 'c. 1894–539 BCE (two main periods)', identityEra: 'bronze' },
  { id: 'neoAssyrian', name: 'Neo-Assyrian Empire', region: 'Near East & Mediterranean', homeland: 'Northern Mesopotamia (Iraq)', period: '911–609 BCE', identityEra: 'iron' },
  { id: 'achaemenid', name: 'Achaemenid Persian Empire', region: 'Near East & Mediterranean', homeland: 'Persia (Iran)', period: '550–330 BCE', identityEra: 'iron' },
  { id: 'carthaginian', name: 'Carthaginian Empire', region: 'Near East & Mediterranean', homeland: 'North Africa (Tunisia)', period: 'c. 650–146 BCE', identityEra: 'iron' },
  { id: 'macedonian', name: 'Macedonian Empire', region: 'Near East & Mediterranean', homeland: 'Macedonia (northern Greece)', period: '336–323 BCE (under Alexander)', identityEra: 'classical' },
  { id: 'roman', name: 'Roman Empire', region: 'Near East & Mediterranean', homeland: 'Italy', period: '27 BCE–476 CE (Republic from 509 BCE)', identityEra: 'iron' },
  { id: 'sasanian', name: 'Sasanian Empire', region: 'Near East & Mediterranean', homeland: 'Persia (Iran)', period: '224–651', identityEra: 'classical' },
  { id: 'byzantine', name: 'Byzantine Empire', region: 'Near East & Mediterranean', homeland: 'Anatolia and the Balkans', period: '330–1453', identityEra: 'classical' },

  // ---------------------------------------------------- Africa
  { id: 'kush', name: 'Kingdom of Kush', region: 'Africa', homeland: 'Nubia (Sudan)', period: 'c. 1070 BCE–350 CE', identityEra: 'iron' },
  { id: 'aksumite', name: 'Aksumite Empire', region: 'Africa', homeland: 'Ethiopia and Eritrea', period: 'c. 100–940', identityEra: 'classical' },
  { id: 'ghana', name: 'Ghana Empire', region: 'Africa', homeland: 'West Africa (Mauritania and Mali)', period: 'c. 300–1200', identityEra: 'classical' },
  { id: 'mali', name: 'Mali Empire', region: 'Africa', homeland: 'West Africa (Mali)', period: 'c. 1235–1670', identityEra: 'medieval' },
  { id: 'songhai', name: 'Songhai Empire', region: 'Africa', homeland: 'West Africa (Niger River)', period: 'c. 1464–1591', identityEra: 'medieval' },
  { id: 'ethiopian', name: 'Ethiopian Empire', region: 'Africa', homeland: 'Ethiopian Highlands', period: '1270–1974', identityEra: 'medieval' },

  // ---------------------------------------------------- South Asia
  { id: 'maurya', name: 'Maurya Empire', region: 'South Asia', homeland: 'Ganges plain (India)', period: 'c. 322–185 BCE', identityEra: 'classical' },
  { id: 'gupta', name: 'Gupta Empire', region: 'South Asia', homeland: 'Northern India', period: 'c. 320–550', identityEra: 'classical' },
  { id: 'chola', name: 'Chola Empire', region: 'South Asia', homeland: 'Southern India (Tamil Nadu)', period: '848–1279', identityEra: 'medieval' },
  { id: 'vijayanagara', name: 'Vijayanagara Empire', region: 'South Asia', homeland: 'Southern India (Deccan)', period: '1336–1646', identityEra: 'medieval' },
  { id: 'mughal', name: 'Mughal Empire', region: 'South Asia', homeland: 'Northern India', period: '1526–1857', identityEra: 'earlyModern' },
  { id: 'maratha', name: 'Maratha Empire', region: 'South Asia', homeland: 'Western India (Maharashtra)', period: '1674–1818', identityEra: 'earlyModern' },

  // ---------------------------------------------------- East Asia
  { id: 'han', name: 'Han Dynasty', region: 'East Asia', homeland: 'China', period: '202 BCE–220 CE', identityEra: 'classical' },
  { id: 'tang', name: 'Tang Dynasty', region: 'East Asia', homeland: 'China', period: '618–907', identityEra: 'medieval' },
  { id: 'song', name: 'Song Dynasty', region: 'East Asia', homeland: 'China', period: '960–1279', identityEra: 'medieval' },
  { id: 'ming', name: 'Ming Dynasty', region: 'East Asia', homeland: 'China', period: '1368–1644', identityEra: 'medieval' },
  { id: 'qing', name: 'Qing Dynasty', region: 'East Asia', homeland: 'China and Manchuria', period: '1644–1912', identityEra: 'earlyModern' },
  { id: 'japan', name: 'Empire of Japan', region: 'East Asia', homeland: 'Japan', period: '1868–1947', identityEra: 'industrial' },

  // ---------------------------------------------------- Southeast Asia
  { id: 'khmer', name: 'Khmer Empire', region: 'Southeast Asia', homeland: 'Cambodia', period: '802–1431', identityEra: 'medieval' },
  { id: 'srivijaya', name: 'Srivijaya', region: 'Southeast Asia', homeland: 'Sumatra (Indonesia)', period: 'c. 650–1275', identityEra: 'medieval' },
  { id: 'majapahit', name: 'Majapahit Empire', region: 'Southeast Asia', homeland: 'Java (Indonesia)', period: '1293–c. 1527', identityEra: 'medieval' },

  // ---------------------------------------------------- Central Asian steppe
  { id: 'gokturk', name: 'Göktürk Khaganate', region: 'Central Asian steppe', homeland: 'Mongolia and Central Asia', period: '552–744', identityEra: 'medieval' },
  { id: 'mongol', name: 'Mongol Empire', region: 'Central Asian steppe', homeland: 'Mongolia', period: '1206–1368', identityEra: 'medieval' },
  { id: 'timurid', name: 'Timurid Empire', region: 'Central Asian steppe', homeland: 'Central Asia (Uzbekistan)', period: '1370–1507', identityEra: 'medieval' },

  // ---------------------------------------------------- Islamic world
  { id: 'umayyad', name: 'Umayyad Caliphate', region: 'Islamic world', homeland: 'Syria', period: '661–750', identityEra: 'medieval' },
  { id: 'abbasid', name: 'Abbasid Caliphate', region: 'Islamic world', homeland: 'Mesopotamia (Iraq)', period: '750–1258', identityEra: 'medieval' },
  { id: 'seljuk', name: 'Seljuk Empire', region: 'Islamic world', homeland: 'Persia and Anatolia', period: '1037–1194', identityEra: 'medieval' },
  { id: 'ottoman', name: 'Ottoman Empire', region: 'Islamic world', homeland: 'Anatolia (Turkey)', period: 'c. 1299–1922', identityEra: 'medieval' },
  { id: 'safavid', name: 'Safavid Empire', region: 'Islamic world', homeland: 'Persia (Iran)', period: '1501–1736', identityEra: 'earlyModern' },

  // ---------------------------------------------------- Europe
  { id: 'holyRoman', name: 'Holy Roman Empire', region: 'Europe', homeland: 'Central Europe (Germany)', period: '800/962–1806', identityEra: 'medieval' },
  { id: 'portuguese', name: 'Portuguese Empire', region: 'Europe', homeland: 'Portugal', period: '1415–1999', identityEra: 'medieval' },
  { id: 'spanish', name: 'Spanish Empire', region: 'Europe', homeland: 'Spain', period: '1492–1976', identityEra: 'earlyModern' },
  { id: 'british', name: 'British Empire', region: 'Europe', homeland: 'Britain', period: 'late 1500s–1997', identityEra: 'earlyModern' },
  { id: 'french', name: 'French Empire', region: 'Europe', homeland: 'France', period: '1534–1980 (colonial); 1804–1815 (Napoleonic)', identityEra: 'earlyModern' },
  { id: 'dutch', name: 'Dutch Empire', region: 'Europe', homeland: 'Netherlands', period: '1602–1975', identityEra: 'earlyModern' },
  { id: 'habsburg', name: 'Habsburg Monarchy (Austria)', region: 'Europe', homeland: 'Austria and Central Europe', period: '1526–1918', identityEra: 'earlyModern' },
  { id: 'russian', name: 'Russian Empire', region: 'Europe', homeland: 'Russia', period: '1721–1917', identityEra: 'earlyModern' },

  // ---------------------------------------------------- Americas
  { id: 'aztec', name: 'Aztec Empire', region: 'Americas', homeland: 'Valley of Mexico', period: '1428–1521', identityEra: 'medieval' },
  { id: 'inca', name: 'Inca Empire', region: 'Americas', homeland: 'Andes (Peru)', period: '1438–1533', identityEra: 'medieval' },
] as const satisfies readonly EmpireDef[];

export type EmpireId = (typeof EMPIRES)[number]['id'];

export function getEmpire(id: EmpireId): EmpireDef {
  const empire = EMPIRES.find((e) => e.id === id);
  if (!empire) throw new Error(`Unknown empire: ${id}`);
  return empire;
}
