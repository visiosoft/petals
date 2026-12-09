// Adds the Firebase file (Android push) when it has been downloaded into this folder.
const fs = require("node:fs");
const path = require("node:path");

module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(fs.existsSync(path.join(__dirname, "google-services.json")) ? { googleServicesFile: "./google-services.json" } : {}),
  },
});
