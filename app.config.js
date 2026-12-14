const appJson = require('./app.json');

module.exports = ({ config }) => {
  const base = appJson.expo || config || {};
  const googleMapsApiKey =
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
    process.env.GOOGLE_MAPS_API_KEY ||
    '';

  const existingPlugins = Array.isArray(base.plugins) ? base.plugins : [];
  const filteredPlugins = existingPlugins.filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return name !== 'react-native-maps' && name !== 'expo-location';
  });

  const mapsPlugin = [
    'react-native-maps',
    googleMapsApiKey
      ? {
          androidGoogleMapsApiKey: googleMapsApiKey,
          iosGoogleMapsApiKey: googleMapsApiKey,
        }
      : {},
  ];

  const locationPlugin = [
    'expo-location',
    {
      locationWhenInUsePermission:
        'ShopEasy uses your location to pinpoint your exact delivery address on Google Maps.',
    },
  ];

  return {
    ...base,
    ios: {
      ...(base.ios || {}),
      infoPlist: {
        ...((base.ios && base.ios.infoPlist) || {}),
        NSLocationWhenInUseUsageDescription:
          'ShopEasy uses your location to pinpoint your exact delivery address on Google Maps.',
      },
    },
    android: {
      ...(base.android || {}),
      config: {
        ...((base.android && base.android.config) || {}),
        ...(googleMapsApiKey
          ? {
              googleMaps: {
                apiKey: googleMapsApiKey,
              },
            }
          : {}),
      },
    },
    plugins: [...filteredPlugins, mapsPlugin, locationPlugin],
  };
};
