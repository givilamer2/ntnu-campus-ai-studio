import type { WeatherType } from '../sim/types';

export const ALESUND_COORDS = {
  latitude: 62.4722,
  longitude: 6.1495,
};

export interface AlesundLiveWeather {
  weather: WeatherType;
  tempC: number;
  windKmh: number;
  wmoCode: number;
  conditionLabel: string;
  fetchedAtMs: number;
}

export function describeWmoCode(wmoCode: number): string {
  if (wmoCode === 0) return 'Clear sky';
  if (wmoCode === 1 || wmoCode === 2) return 'Partly cloudy';
  if (wmoCode === 3) return 'Overcast';
  if (wmoCode === 45 || wmoCode === 48) return 'Coastal fog';
  if ([51, 53, 55, 56, 57].includes(wmoCode)) return 'Drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(wmoCode)) return 'Rain showers';
  if ([71, 73, 75, 77, 85, 86].includes(wmoCode)) return 'Snow';
  if ([95, 96, 99].includes(wmoCode)) return 'Thunderstorm';
  return 'Nordic sky';
}

export function mapWmoToWeatherType(
  wmoCode: number,
  windKmh: number,
  localHour = 12,
): WeatherType {
  if ([71, 73, 75, 77, 85, 86].includes(wmoCode)) {
    return 'snow';
  }
  if (
    [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99].includes(
      wmoCode,
    )
  ) {
    return 'rain';
  }
  if (wmoCode === 45 || wmoCode === 48 || wmoCode === 3) {
    return 'overcast';
  }
  if (windKmh >= 24) {
    return 'breeze';
  }
  // Clear nights stay clear: the astronomical sky handles darkness and stars.
  // Aurora remains an explicit weather choice rather than being inferred from
  // a clear night.
  return 'sun';
}

export async function fetchAlesundWeather(
  signal?: AbortSignal,
): Promise<AlesundLiveWeather> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${ALESUND_COORDS.latitude}&longitude=${ALESUND_COORDS.longitude}&current=temperature_2m,weather_code,wind_speed_10m&timezone=Europe%2FOslo`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    current?: {
      temperature_2m?: number;
      weather_code?: number;
      wind_speed_10m?: number;
      time?: string;
    };
  };
  const current = json.current;
  if (!current || typeof current.weather_code !== 'number') {
    throw new Error('Malformed Open-Meteo weather payload');
  }
  const wmoCode = current.weather_code;
  const tempC =
    typeof current.temperature_2m === 'number'
      ? Math.round(current.temperature_2m * 10) / 10
      : 7;
  const windKmh =
    typeof current.wind_speed_10m === 'number'
      ? Math.round(current.wind_speed_10m * 10) / 10
      : 10;

  let localHour = new Date().getHours();
  if (typeof current.time === 'string' && current.time.includes('T')) {
    const parsedH = Number.parseInt(current.time.split('T')[1].slice(0, 2), 10);
    if (!Number.isNaN(parsedH)) localHour = parsedH;
  }

  return {
    weather: mapWmoToWeatherType(wmoCode, windKmh, localHour),
    tempC,
    windKmh,
    wmoCode,
    conditionLabel: describeWmoCode(wmoCode),
    fetchedAtMs: Date.now(),
  };
}
