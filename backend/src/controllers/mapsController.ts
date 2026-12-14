import { Request, Response } from 'express';
import { ENV } from '../config/env';

interface GoogleAddressComponent {
  long_name: string;
  short_name: string;
  types: string[];
}

const parseAddressComponents = (
  components: GoogleAddressComponent[] = [],
  formattedAddress: string = '',
  placeName?: string
) => {
  const getComp = (type: string) =>
    components.find((c) => c.types.includes(type))?.long_name || '';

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

// GET /api/v1/customer/maps/autocomplete?input=...&sessiontoken=...&country=ng
export const mapsAutocomplete = async (req: Request, res: Response): Promise<void> => {
  try {
    const input = String(req.query.input || '').trim();
    const sessiontoken = String(req.query.sessiontoken || '').trim();
    const country = String(req.query.country || 'ng').trim().toLowerCase();

    if (input.length < 2) {
      res.json({ success: true, data: { predictions: [], source: 'google' } });
      return;
    }

    const apiKey = ENV.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        success: false,
        configured: false,
        message: 'Google Maps API key is not configured on the backend.',
      });
      return;
    }

    const params = new URLSearchParams({
      input,
      key: apiKey,
      language: 'en',
    });
    if (sessiontoken) params.set('sessiontoken', sessiontoken);
    if (country && country !== 'all') params.set('components', `country:${country}`);

    const response = await fetch(
      `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params.toString()}`
    );
    const data: any = await response.json();

    if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
      res.status(502).json({
        success: false,
        message: data.error_message || `Google Places error: ${data.status}`,
      });
      return;
    }

    const predictions = (data.predictions || []).map((p: any) => ({
      placeId: p.place_id,
      description: p.description,
      mainText: p.structured_formatting?.main_text || p.description,
      secondaryText: p.structured_formatting?.secondary_text || '',
    }));

    res.json({
      success: true,
      data: { predictions, source: 'google' },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error?.message || 'Failed to fetch address suggestions.',
    });
  }
};

// GET /api/v1/customer/maps/place-details?placeId=...&sessiontoken=...
export const mapsPlaceDetails = async (req: Request, res: Response): Promise<void> => {
  try {
    const placeId = String(req.query.placeId || '').trim();
    const sessiontoken = String(req.query.sessiontoken || '').trim();

    if (!placeId) {
      res.status(400).json({ success: false, message: 'placeId is required' });
      return;
    }

    const apiKey = ENV.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        success: false,
        configured: false,
        message: 'Google Maps API key is not configured on the backend.',
      });
      return;
    }

    const params = new URLSearchParams({
      place_id: placeId,
      fields: 'address_components,formatted_address,geometry,name,place_id',
      key: apiKey,
    });
    if (sessiontoken) params.set('sessiontoken', sessiontoken);

    const response = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json?${params.toString()}`
    );
    const data: any = await response.json();

    if (data.status !== 'OK' || !data.result) {
      res.status(502).json({
        success: false,
        message: data.error_message || `Google Place Details error: ${data.status}`,
      });
      return;
    }

    const result = data.result;
    const parsed = parseAddressComponents(
      result.address_components,
      result.formatted_address,
      result.name
    );

    res.json({
      success: true,
      data: {
        placeId: result.place_id || placeId,
        ...parsed,
        latitude: result.geometry?.location?.lat,
        longitude: result.geometry?.location?.lng,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error?.message || 'Failed to load place details.',
    });
  }
};

// GET /api/v1/customer/maps/reverse-geocode?lat=...&lng=...
export const mapsReverseGeocode = async (req: Request, res: Response): Promise<void> => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);

    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({ success: false, message: 'Valid lat and lng coordinates are required' });
      return;
    }

    const apiKey = ENV.GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      res.status(503).json({
        success: false,
        configured: false,
        message: 'Google Maps API key is not configured on the backend.',
      });
      return;
    }

    const params = new URLSearchParams({
      latlng: `${lat},${lng}`,
      key: apiKey,
      language: 'en',
    });

    const response = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`
    );
    const data: any = await response.json();

    if (data.status !== 'OK' || !data.results?.length) {
      res.status(404).json({
        success: false,
        message: data.error_message || 'No address found for these coordinates.',
      });
      return;
    }

    const best = data.results[0];
    const parsed = parseAddressComponents(best.address_components, best.formatted_address);

    res.json({
      success: true,
      data: {
        placeId: best.place_id,
        ...parsed,
        latitude: lat,
        longitude: lng,
      },
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      message: error?.message || 'Failed to reverse geocode coordinates.',
    });
  }
};
