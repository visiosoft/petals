/**
 * Adds to app.json:
 * - the Google Maps keys from the environment (see .env.example). Android maps need
 *   GOOGLE_MAPS_ANDROID_KEY; on iPhone, Apple Maps is used unless GOOGLE_MAPS_IOS_KEY is set.
 * - the Firebase file (Android push), when google-services.json has been downloaded into this folder.
 * Rebuild the app after changing either.
 */
const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => {
  const androidGoogleMapsApiKey = process.env.GOOGLE_MAPS_ANDROID_KEY || undefined;
  const iosGoogleMapsApiKey = process.env.GOOGLE_MAPS_IOS_KEY || undefined;
  const hasFirebase = fs.existsSync(path.join(__dirname, "google-services.json"));

  let result = config;
  if (androidGoogleMapsApiKey || iosGoogleMapsApiKey) {
    result = {
      ...result,
      plugins: [...result.plugins, ["react-native-maps", { androidGoogleMapsApiKey, iosGoogleMapsApiKey }]],
      extra: { ...result.extra, googleMapsOnIos: !!iosGoogleMapsApiKey, googleMapsOnAndroid: !!androidGoogleMapsApiKey },
    };
  }
  if (hasFirebase) result = { ...result, android: { ...result.android, googleServicesFile: "./google-services.json" } };
  return result;
};
