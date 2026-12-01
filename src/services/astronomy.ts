/**
 * Real-sky maths for NTNU Ålesund.
 *
 * The game clock starts at the real Europe/Oslo time and the sun, moon, and
 * stars are computed for Ålesund's latitude/longitude and the real date. This
 * keeps the visible sky and the HUD clock consistent while still letting the
 * in-game time controls speed the cycle up.
 */

export const ALESUND_LAT = 62.4722;
export const ALESUND_LON = 6.1495;

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const OSLO_TZ = 'Europe/Oslo';
const J2000 = 2451545.0;

export interface EquatorialPoint {
  rightAscension: number;
  declination: number;
}

export interface HorizontalPoint {
  altitude: number;
  azimuth: number;
}

export interface SolarPosition extends EquatorialPoint, HorizontalPoint {
  eclipticLongitude: number;
  localSiderealTime: number;
}

export interface LunarPosition extends EquatorialPoint, HorizontalPoint {
  illumination: number;
}

export interface SkyState {
  date: Date;
  sun: SolarPosition;
  moon: LunarPosition;
}

function normaliseDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

function osloOffsetMinutes(date: Date): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: OSLO_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const hour = get('hour') % 24;
    const asUtc = Date.UTC(
      get('year'),
      get('month') - 1,
      get('day'),
      hour,
      get('minute'),
      get('second'),
    );
    return Math.round((asUtc - date.getTime()) / 60000);
  } catch {
    return 60;
  }
}

/** Real local time in Ålesund as minutes after midnight. */
export function getAlesundMinuteOfDay(now = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: OSLO_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value) % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value) || 0;
    return Math.min(1439, Math.max(0, hour * 60 + minute));
  } catch {
    return 12 * 60;
  }
}

/** Short real local date in Ålesund, e.g. "Mon 1 Dec". */
export function getAlesundDateLabel(now = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: OSLO_TZ,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    }).format(now);
  }
}

/**
 * Converts the game's day/time into the UTC instant that represents that local
 * Ålesund time. `dayCount` starts at 1; subsequent game days advance one date.
 */
export function getAlesundDate(simMinuteOfDay: number, dayCount: number, now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: OSLO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = Number(parts.find((p) => p.type === 'year')?.value);
  const month = Number(parts.find((p) => p.type === 'month')?.value);
  const day = Number(parts.find((p) => p.type === 'day')?.value);
  const midnightUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  const minute = Math.max(0, Math.min(1440, simMinuteOfDay));
  const guess = new Date(midnightUtc + minute * 60000 + Math.max(0, dayCount - 1) * 86400000);
  const offset = osloOffsetMinutes(guess);
  return new Date(guess.getTime() - offset * 60000);
}

export function equatorialToHorizontal(
  rightAscensionDeg: number,
  declinationDeg: number,
  latitudeDeg: number,
  localSiderealTimeDeg: number,
): HorizontalPoint {
  const ha = (localSiderealTimeDeg - rightAscensionDeg) * DEG;
  const dec = declinationDeg * DEG;
  const lat = latitudeDeg * DEG;
  const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(ha);
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;
  const azimuth =
    Math.atan2(
      -Math.sin(ha) * Math.cos(dec),
      Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(ha),
    ) * RAD;
  return { altitude, azimuth: normaliseDegrees(azimuth) };
}

export function solarPosition(date: Date): SolarPosition {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - J2000) / 36525;

  const L0 = normaliseDegrees(280.46646 + T * (36000.76983 + T * 0.0003032));
  const M = normaliseDegrees(357.52911 + T * (35999.05029 - 0.0001537 * T));
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C =
    Math.sin(M * DEG) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * M * DEG) * (0.019993 - 0.000101 * T) +
    Math.sin(3 * M * DEG) * 0.000289;
  const trueLongitude = L0 + C;
  const omega = 125.04 - 1934.136 * T;
  const lambda = trueLongitude - 0.00569 - 0.00478 * Math.sin(omega * DEG);
  const epsilon0 =
    23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const epsilon = epsilon0 + 0.00256 * Math.cos(omega * DEG);

  const declination = Math.asin(Math.sin(epsilon * DEG) * Math.sin(lambda * DEG)) * RAD;
  const rightAscension = normaliseDegrees(
    Math.atan2(Math.cos(epsilon * DEG) * Math.sin(lambda * DEG), Math.cos(lambda * DEG)) * RAD,
  );

  const gmst = normaliseDegrees(
    280.46061837 +
      360.98564736629 * (jd - J2000) +
      0.000387933 * T * T -
      (T * T * T) / 38710000,
  );
  const localSiderealTime = normaliseDegrees(gmst + ALESUND_LON);
  const horizontal = equatorialToHorizontal(
    rightAscension,
    declination,
    ALESUND_LAT,
    localSiderealTime,
  );

  return {
    rightAscension,
    declination,
    altitude: horizontal.altitude,
    azimuth: horizontal.azimuth,
    eclipticLongitude: lambda,
    localSiderealTime,
  };
}

/** Low-precision lunar ephemeris: good enough for a believable moon and phase. */
export function lunarPosition(date: Date, sunEclipticLongitude: number): LunarPosition {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const d = jd - J2000;
  const T = d / 36525;

  const meanLongitude = normaliseDegrees(218.316 + 13.176396 * d);
  const meanAnomaly = normaliseDegrees(134.963 + 13.064993 * d);
  const argumentLatitude = normaliseDegrees(93.272 + 13.22935 * d);

  const eclipticLongitude = normaliseDegrees(
    meanLongitude + 6.289 * Math.sin(meanAnomaly * DEG),
  );
  const eclipticLatitude = 5.128 * Math.sin(argumentLatitude * DEG);
  const obliquity = 23.4392911 - 0.0130042 * T;

  const lambda = eclipticLongitude * DEG;
  const beta = eclipticLatitude * DEG;
  const eps = obliquity * DEG;
  const rightAscension = normaliseDegrees(
    Math.atan2(
      Math.sin(lambda) * Math.cos(eps) - Math.tan(beta) * Math.sin(eps),
      Math.cos(lambda),
    ) * RAD,
  );
  const declination =
    Math.asin(
      Math.max(-1, Math.min(1, Math.sin(beta) * Math.cos(eps) + Math.cos(beta) * Math.sin(eps) * Math.sin(lambda))),
    ) * RAD;

  const elongation = (eclipticLongitude - sunEclipticLongitude) * DEG;
  const illumination = 0.5 * (1 - Math.cos(elongation));

  const jdNow = date.getTime() / 86400000 + 2440587.5;
  const Tnow = (jdNow - J2000) / 36525;
  const gmst = normaliseDegrees(
    280.46061837 +
      360.98564736629 * (jdNow - J2000) +
      0.000387933 * Tnow * Tnow -
      (Tnow * Tnow * Tnow) / 38710000,
  );
  const localSiderealTime = normaliseDegrees(gmst + ALESUND_LON);
  const horizontal = equatorialToHorizontal(
    rightAscension,
    declination,
    ALESUND_LAT,
    localSiderealTime,
  );

  return {
    rightAscension,
    declination,
    altitude: horizontal.altitude,
    azimuth: horizontal.azimuth,
    illumination: Math.max(0, Math.min(1, illumination)),
  };
}

export function getSkyState(date: Date): SkyState {
  const sun = solarPosition(date);
  const moon = lunarPosition(date, sun.eclipticLongitude);
  return { date, sun, moon };
}

/** Scene-space unit vector for a horizontal sky position (north = -Z, east = +X). */
export function horizontalToScene(
  altitudeDeg: number,
  azimuthDeg: number,
  radius: number,
): [number, number, number] {
  const alt = altitudeDeg * DEG;
  const az = azimuthDeg * DEG;
  const horizontal = Math.cos(alt) * radius;
  return [
    horizontal * Math.sin(az),
    Math.sin(alt) * radius,
    -horizontal * Math.cos(az),
  ];
}
