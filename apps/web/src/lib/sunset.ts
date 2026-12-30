/**
 * Coucher du soleil, calculé dans le navigateur : aucun service extérieur n'est appelé.
 * Usual formula (NOAA), right within a minute or two at our latitudes. Hills and buildings are not taken into account.
 */
import { normalize } from './format'

const DAY_MS = 24 * 3_600_000
const RAD = Math.PI / 180
/** The upper edge of the sun touches the horizon, refraction included. */
const HORIZON = 90.833

/** Latitude, longitude. A hundredth of a degree is enough: a quarter of a degree of longitude is one minute. */
export type Place = readonly [latitude: number, longitude: number]

/** The sun at an instant: its declination (radians), and how far a sundial is ahead of the clock (minutes). */
function sunAt(ms: number) {
  const t = (ms / DAY_MS + 2440587.5 - 2451545) / 36525
  const meanLongitude = (280.46646 + t * (36000.76983 + t * 0.0003032)) * RAD
  const anomaly = (357.52911 + t * (35999.05029 - 0.0001537 * t)) * RAD
  const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t)
  const centre = (1.914602 - t * 0.004817) * Math.sin(anomaly) + 0.019993 * Math.sin(2 * anomaly) + 0.000289 * Math.sin(3 * anomaly)
  const node = (125.04 - 1934.136 * t) * RAD
  const longitude = meanLongitude + (centre - 0.00569 - 0.00478 * Math.sin(node)) * RAD
  const tilt = (23.4393 - 0.013 * t + 0.00256 * Math.cos(node)) * RAD
  const y = Math.tan(tilt / 2) ** 2
  const equation =
    y * Math.sin(2 * meanLongitude) -
    2 * e * Math.sin(anomaly) +
    4 * e * y * Math.sin(anomaly) * Math.cos(2 * meanLongitude) -
    0.5 * y * y * Math.sin(4 * meanLongitude) -
    1.25 * e * e * Math.sin(2 * anomaly)
  return { declination: Math.asin(Math.sin(tilt) * Math.sin(longitude)), equation: (4 * equation) / RAD }
}

/** Instant of the sunset on this day (YYYY-MM-DD) at this place; undefined where the sun does not set, or does not rise. */
export function sunset(day: string, [latitude, longitude]: Place): string | undefined {
  const start = Date.parse(day)
  let minutes = 18 * 60 - 4 * longitude
  // The sun moves a little between noon and the evening: the second pass corrects it.
  for (let pass = 0; pass < 3; pass++) {
    const { declination, equation } = sunAt(start + minutes * 60_000)
    const cos = Math.cos(HORIZON * RAD) / (Math.cos(latitude * RAD) * Math.cos(declination)) - Math.tan(latitude * RAD) * Math.tan(declination)
    if (Math.abs(cos) > 1) return undefined
    minutes = 720 - 4 * longitude - equation + (4 * Math.acos(cos)) / RAD
  }
  return new Date(start + minutes * 60_000).toISOString()
}

/** Cities offered in the settings: the nearest one is enough. */
export const CITIES: Readonly<Record<string, Place>> = {
  Agen: [44.2, 0.62],
  Ajaccio: [41.93, 8.74],
  Albi: [43.93, 2.15],
  Amiens: [49.89, 2.3],
  Angers: [47.47, -0.55],
  Angoulême: [45.65, 0.16],
  Annecy: [45.9, 6.12],
  Arras: [50.29, 2.78],
  Aurillac: [44.93, 2.44],
  Auxerre: [47.8, 3.57],
  Avignon: [43.95, 4.81],
  'Bar-le-Duc': [48.77, 5.16],
  Bastia: [42.7, 9.45],
  Bayonne: [43.49, -1.47],
  Beauvais: [49.43, 2.08],
  Belfort: [47.64, 6.86],
  Besançon: [47.24, 6.02],
  Blois: [47.59, 1.33],
  Bordeaux: [44.84, -0.58],
  'Bourg-en-Bresse': [46.2, 5.23],
  Bourges: [47.08, 2.4],
  Brest: [48.39, -4.49],
  Bruxelles: [50.85, 4.35],
  Caen: [49.18, -0.37],
  Cahors: [44.45, 1.44],
  Calais: [50.95, 1.86],
  Carcassonne: [43.21, 2.35],
  Cayenne: [4.94, -52.33],
  'Châlons-en-Champagne': [48.96, 4.36],
  Chambéry: [45.57, 5.92],
  Chartres: [48.45, 1.49],
  Châteauroux: [46.81, 1.69],
  Chaumont: [48.11, 5.14],
  'Clermont-Ferrand': [45.78, 3.08],
  Colmar: [48.08, 7.36],
  Digne: [44.09, 6.24],
  Dijon: [47.32, 5.04],
  Épinal: [48.17, 6.45],
  Évreux: [49.02, 1.15],
  Évry: [48.62, 2.44],
  Foix: [42.96, 1.61],
  'Fort-de-France': [14.61, -61.07],
  Gap: [44.56, 6.08],
  Genève: [46.2, 6.14],
  Grenoble: [45.19, 5.72],
  Guéret: [46.17, 1.87],
  'La Roche-sur-Yon': [46.67, -1.43],
  'La Rochelle': [46.16, -1.15],
  Laon: [49.56, 3.62],
  Lausanne: [46.52, 6.63],
  Laval: [48.07, -0.77],
  'Le Havre': [49.49, 0.11],
  'Le Mans': [48.0, 0.2],
  'Le Puy-en-Velay': [45.04, 3.88],
  Liège: [50.63, 5.57],
  Lille: [50.63, 3.06],
  Limoges: [45.83, 1.26],
  'Lons-le-Saunier': [46.67, 5.55],
  Luxembourg: [49.61, 6.13],
  Lyon: [45.76, 4.84],
  Mâcon: [46.31, 4.83],
  Mamoudzou: [-12.78, 45.23],
  Marseille: [43.3, 5.37],
  Meaux: [48.96, 2.88],
  Melun: [48.54, 2.66],
  Mende: [44.52, 3.5],
  Metz: [49.12, 6.18],
  Monaco: [43.74, 7.42],
  Montauban: [44.02, 1.35],
  'Mont-de-Marsan': [43.89, -0.5],
  Montpellier: [43.61, 3.88],
  Moulins: [46.57, 3.33],
  Mulhouse: [47.75, 7.34],
  Nancy: [48.69, 6.18],
  Nantes: [47.22, -1.55],
  Nevers: [46.99, 3.16],
  Nice: [43.7, 7.27],
  Nîmes: [43.84, 4.36],
  Niort: [46.32, -0.46],
  Orléans: [47.9, 1.91],
  Paris: [48.86, 2.35],
  Pau: [43.3, -0.37],
  Périgueux: [45.18, 0.72],
  Perpignan: [42.69, 2.9],
  'Pointe-à-Pitre': [16.24, -61.53],
  Poitiers: [46.58, 0.34],
  Pontoise: [49.05, 2.1],
  Privas: [44.74, 4.6],
  Quimper: [48.0, -4.1],
  Reims: [49.26, 4.03],
  Rennes: [48.11, -1.68],
  Rodez: [44.35, 2.57],
  Rouen: [49.44, 1.1],
  'Saint-Brieuc': [48.51, -2.77],
  'Saint-Denis de La Réunion': [-20.88, 55.45],
  'Saint-Étienne': [45.44, 4.39],
  'Saint-Lô': [49.12, -1.09],
  'Saint-Quentin-en-Yvelines': [48.77, 2.03],
  Strasbourg: [48.57, 7.75],
  Tarbes: [43.23, 0.08],
  Toulon: [43.12, 5.93],
  Toulouse: [43.6, 1.44],
  Tours: [47.39, 0.69],
  Troyes: [48.3, 4.07],
  Tulle: [45.27, 1.77],
  Valence: [44.93, 4.89],
  Vannes: [47.66, -2.76],
  Versailles: [48.8, 2.13],
  Vesoul: [47.62, 6.16],
}

const words = (text: string) => normalize(text).replace(/[^a-z]+/g, ' ').trim()
const BY_NAME = new Map(Object.keys(CITIES).map((name) => [words(name), name]))

/** The city of the list that has this name, whatever the accents, the hyphens or a number (« Lyon 3 »); never a guess. */
export const knownCity = (text: string) => BY_NAME.get(words(text))

/** The city whose sunset is shown: the one chosen in the settings, or else the city of the church when it is in the list. */
export const sunsetCityOf = ({ city, sunsetCity }: { city: string; sunsetCity?: string }) => knownCity(sunsetCity || city)
