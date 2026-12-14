import * as Location from 'expo-location';
import { API_URL } from './api';

export interface PlacePrediction {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
  source?: 'google' | 'osm';
  // Present when sourced from OSM fallback so we don't need a second lookup
  latitude?: number;
  longitude?: number;
  street?: string;
  city?: string;
  state?: string;
}

export interface ResolvedPlaceAddress {
  placeId?: string;
  formattedAddress: string;
  street: string;
  city: string;
  state: string;
  country?: string;
  latitude: number;
  longitude: number;
  source: 'google' | 'device' | 'osm';
}

const CLIENT_GOOGLE_MAPS_KEY = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';

export const hasClientGoogleMapsKey = (): boolean => Boolean(CLIENT_GOOGLE_MAPS_KEY.trim());

export const createSessionToken = (): string =>
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

interface GoogleAddressComponent {
  long_name?: string;
  short_name?: string;
  longText?: string;
  shortText?: string;
  types: string[];
}

const parseGoogleComponents = (
  components: GoogleAddressComponent[] = [],
  formattedAddress: string = '',
  placeName?: string
) => {
  const getComp = (type: string) => {
    const match = components.find((c) => Array.isArray(c.types) && c.types.includes(type));
    return match?.longText || match?.long_name || '';
  };

  const streetNumber = getComp('street_number');
  const route = getComp('route');
  const sublocality =
    getComp('sublocality_level_1') ||
    getComp('sublocality') ||
    getComp('neighborhood');
  const city =
    getComp('locality') ||
    getComp('administrative_area_level_2') ||
    sublocality ||
    '';
  const state = getComp('administrative_area_level_1') || '';
  const country = getComp('country') || 'Nigeria';

  const streetParts = [streetNumber, route].filter(Boolean).join(' ').trim();
  let street = streetParts;
  if (!street && placeName && !placeName.toLowerCase().includes(city.toLowerCase())) {
    street = sublocality ? `${placeName}, ${sublocality}` : placeName;
  } else if (street && sublocality && !street.toLowerCase().includes(sublocality.toLowerCase())) {
    street = `${street}, ${sublocality}`;
  } else if (!street) {
    street = formattedAddress.split(',')[0]?.trim() || formattedAddress;
  }

  return {
    street: street || formattedAddress,
    city: city || state || 'Lagos',
    state: state || city || 'Lagos State',
    country,
    formattedAddress,
  };
};

/**
 * Search address autocomplete suggestions.
 * 1. Tries backend Google Places proxy (/customer/maps/autocomplete) — keeps API key server-side.
 * 2. Falls back to direct Google Places API if EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is configured.
 * 3. Falls back to OpenStreetMap Nominatim so search still works even before a Google key is set.
 */
export const searchAddressAutocomplete = async (
  query: string,
  sessionToken?: string,
  country: string = 'ng'
): Promise<{ predictions: PlacePrediction[]; source: 'google' | 'osm' }> => {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    return { predictions: [], source: 'google' };
  }

  // 1. Try Backend Google Places Proxy
  try {
    const params = new URLSearchParams({
      input: trimmed,
      country,
    });
    if (sessionToken) params.set('sessiontoken', sessionToken);

    const res = await fetch(`${API_URL}/customer/maps/autocomplete?${params.toString()}`);
    if (res.ok) {
      const json = await res.json();
      if (json?.success && Array.isArray(json?.data?.predictions)) {
        return {
          predictions: json.data.predictions.map((p: any) => ({
            ...p,
            source: 'google' as const,
          })),
          source: 'google',
        };
      }
    }
  } catch {
    // Fall through to client Google key or OSM fallback
  }

  // 2. Direct Google Places API (New) if EXPO_PUBLIC_GOOGLE_MAPS_API_KEY is set
  if (CLIENT_GOOGLE_MAPS_KEY) {
    try {
      const body: Record<string, any> = {
        input: trimmed,
        languageCode: 'en',
      };
      if (sessionToken) body.sessionToken = sessionToken;
      if (country && country !== 'all') body.includedRegionCodes = [country];

      const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': CLIENT_GOOGLE_MAPS_KEY,
        },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        const data = await res.json();
        const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
        return {
          predictions: suggestions
            .map((s: any) => s?.placePrediction)
            .filter(Boolean)
            .map((p: any) => ({
              placeId: p.placeId,
              description: p.text?.text || '',
              mainText: p.structuredFormat?.mainText?.text || p.text?.text || '',
              secondaryText: p.structuredFormat?.secondaryText?.text || '',
              source: 'google' as const,
            })),
          source: 'google',
        };
      }
    } catch {
      // Fall through to OSM fallback
    }
  }

  // 3. Fallback: OpenStreetMap Nominatim (ensures search works even if Google key isn't configured yet)
  try {
    const params = new URLSearchParams({
      q: trimmed,
      format: 'json',
      addressdetails: '1',
      limit: '6',
    });
    if (country && country !== 'all') {
      params.set('countrycodes', country);
    }

    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: {
        'Accept-Language': 'en',
        'User-Agent': 'ShopEasyMobileApp/1.0',
      },
    });
    if (res.ok) {
      const items: any[] = await res.json();
      const predictions: PlacePrediction[] = (items || []).map((item: any) => {
        const addr = item.address || {};
        const road = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
        const suburb = addr.suburb || addr.neighbourhood || addr.quarter || '';
        const city = addr.city || addr.town || addr.village || addr.county || suburb || 'Lagos';
        const state = addr.state || city || 'Lagos State';
        const street = road
          ? suburb && !road.toLowerCase().includes(suburb.toLowerCase())
            ? `${road}, ${suburb}`
            : road
          : item.name || item.display_name?.split(',')[0]?.trim() || trimmed;

        return {
          placeId: `osm:${item.place_id}`,
          description: item.display_name || street,
          mainText: item.name || street,
          secondaryText: [suburb, city, state].filter(Boolean).join(', '),
          source: 'osm' as const,
          latitude: Number(item.lat),
          longitude: Number(item.lon),
          street,
          city,
          state,
        };
      });
      return { predictions, source: 'osm' };
    }
  } catch {
    // Ignore fallback failure
  }

  return { predictions: [], source: 'osm' };
};

/**
 * Resolve a selected autocomplete prediction into exact coordinates + structured address.
 */
export const getPlaceDetails = async (
  prediction: PlacePrediction,
  sessionToken?: string
): Promise<ResolvedPlaceAddress | null> => {
  // If prediction came from OSM fallback, coordinates are already embedded
  if (
    prediction.source === 'osm' &&
    typeof prediction.latitude === 'number' &&
    typeof prediction.longitude === 'number'
  ) {
    return {
      placeId: prediction.placeId,
      formattedAddress: prediction.description,
      street: prediction.street || prediction.mainText,
      city: prediction.city || 'Lagos',
      state: prediction.state || 'Lagos State',
      country: 'Nigeria',
      latitude: prediction.latitude,
      longitude: prediction.longitude,
      source: 'osm',
    };
  }

  // 1. Try Backend Google Place Details Proxy
  try {
    const params = new URLSearchParams({ placeId: prediction.placeId });
    if (sessionToken) params.set('sessiontoken', sessionToken);

    const res = await fetch(`${API_URL}/customer/maps/place-details?${params.toString()}`);
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.data && typeof json.data.latitude === 'number') {
        return {
          ...json.data,
          source: 'google',
        };
      }
    }
  } catch {
    // Fall through to client Google key
  }

  // 2. Direct Google Place Details API (New)
  if (CLIENT_GOOGLE_MAPS_KEY) {
    try {
      const params = new URLSearchParams({ languageCode: 'en' });
      if (sessionToken) params.set('sessionToken', sessionToken);

      const res = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(
          prediction.placeId
        )}?${params.toString()}`,
        {
          headers: {
            'X-Goog-Api-Key': CLIENT_GOOGLE_MAPS_KEY,
            'X-Goog-FieldMask': 'id,displayName,formattedAddress,location,addressComponents',
          },
        }
      );
      if (res.ok) {
        const place = await res.json();
        if (place?.location) {
          const parsed = parseGoogleComponents(
            place.addressComponents || [],
            place.formattedAddress || '',
            place.displayName?.text
          );
          return {
            placeId: place.id || prediction.placeId,
            ...parsed,
            latitude: place.location.latitude,
            longitude: place.location.longitude,
            source: 'google',
          };
        }
      }
    } catch {
      // Fall through
    }
  }

  return null;
};

/**
 * Reverse geocode map pin / GPS coordinates into a structured street, city, state address.
 * 1. Backend Google Geocoding proxy
 * 2. Direct Google Geocoding API (if client key set)
 * 3. Native expo-location reverseGeocodeAsync (always works on iOS/Android)
 */
export const reverseGeocodeCoordinates = async (
  latitude: number,
  longitude: number
): Promise<ResolvedPlaceAddress> => {
  // 1. Backend Google Geocoding Proxy
  try {
    const res = await fetch(
      `${API_URL}/customer/maps/reverse-geocode?lat=${encodeURIComponent(
        String(latitude)
      )}&lng=${encodeURIComponent(String(longitude))}`
    );
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.data?.street) {
        return {
          ...json.data,
          latitude,
          longitude,
          source: 'google',
        };
      }
    }
  } catch {
    // Fall through
  }

  // 2. Direct Google Geocoding API
  if (CLIENT_GOOGLE_MAPS_KEY) {
    try {
      const params = new URLSearchParams({
        latlng: `${latitude},${longitude}`,
        key: CLIENT_GOOGLE_MAPS_KEY,
        language: 'en',
      });
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`
      );
      const data = await res.json();
      if (data.status === 'OK' && data.results?.length) {
        const best = data.results[0];
        const parsed = parseGoogleComponents(best.address_components, best.formatted_address);
        return {
          placeId: best.place_id,
          ...parsed,
          latitude,
          longitude,
          source: 'google',
        };
      }
    } catch {
      // Fall through
    }
  }

  // 3. Native expo-location reverseGeocodeAsync
  try {
    const results = await Location.reverseGeocodeAsync({ latitude, longitude });
    if (results && results.length > 0) {
      const r = results[0];
      const streetParts = [r.streetNumber, r.street].filter(Boolean).join(' ').trim();
      const district = r.district || r.subregion || '';
      const street =
        streetParts ||
        r.name ||
        district ||
        `Pinned Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;
      const city = r.city || r.subregion || r.district || 'Lagos';
      const state = r.region || city || 'Lagos State';
      const formattedAddress =
        r.formattedAddress ||
        [street, district && !street.includes(district) ? district : '', city, state, r.country]
          .filter(Boolean)
          .join(', ');

      return {
        formattedAddress,
        street,
        city,
        state,
        country: r.country || 'Nigeria',
        latitude,
        longitude,
        source: 'device',
      };
    }
  } catch {
    // Ignore native geocoder failure
  }

  return {
    formattedAddress: `Pinned Location (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`,
    street: `Pinned Location (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`,
    city: 'Lagos',
    state: 'Lagos State',
    country: 'Nigeria',
    latitude,
    longitude,
    source: 'device',
  };
};
