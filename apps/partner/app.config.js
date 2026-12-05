/**
 * Adds the Google Maps keys from the environment (see .env.example) to app.json.
 * Android maps need GOOGLE_MAPS_ANDROID_KEY. On iPhone, Apple Maps is used unless GOOGLE_MAPS_IOS_KEY is set.
 * Rebuild the app after changing a key.
 */
module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_KEY || undefined;
  const iosGoogleMapsApiKey = process.env.GOOGLE_MAPS_IOS_KEY || undefined;
  if (!androidGoogleMapsApiKey && !iosGoogleMapsApiKey) return config;
  return {
    ...config,
    plugins: [...config.plugins, ["react-native-maps", { androidGoogleMapsApiKey, iosGoogleMapsApiKey }]],
    extra: { ...config.extra, googleMapsOnIos: !!iosGoogleMapsApiKey, googleMapsOnAndroid: !!androidGoogleMapsApiKey },
  };
};
