const palette = require('../theme.json');
const buildEnvironment = process.env.APP_ENV || process.env.EAS_BUILD_PROFILE;
const isDevelopment = buildEnvironment
  ? buildEnvironment === 'development'
  : process.env.NODE_ENV === 'development';

const endpoint = process.env.EXPO_PUBLIC_APP_ENV === 'staging' ? process.env.EXPO_PUBLIC_API_URL_STAGING : process.env.EXPO_PUBLIC_API_URL_PRODUCTION;
if (!isDevelopment && !endpoint?.startsWith('https://')) {
  throw new Error('Production and preview builds require EXPO_PUBLIC_API_URL_PRODUCTION to use HTTPS.');
}

module.exports = ({config}) => {
  const {NSAppTransportSecurity, NSLocalNetworkUsageDescription, ...productionInfoPlist} = config.ios.infoPlist || {};

  return {
    ...config,
    icon:'./assets/icon.png',
    backgroundColor:palette.dark.background,
    plugins:[...config.plugins,['expo-splash-screen',{
      image:'./assets/foreground.png',imageWidth:132,backgroundColor:palette.dark.background,
      dark:{backgroundColor:palette.dark.background,image:'./assets/foreground.png'}
    }]],
    ios: {
      ...config.ios,
      infoPlist: isDevelopment
        ? {
            ...productionInfoPlist,
            NSLocalNetworkUsageDescription: 'HeyBrighty connects to local development services.',
            NSAppTransportSecurity: {
              NSAllowsLocalNetworking: true,
              NSExceptionDomains: {
                localhost: {NSExceptionAllowsInsecureHTTPLoads: true},
              },
            },
          }
        : productionInfoPlist,
    },
    android: {
      ...config.android,
      adaptiveIcon:{foregroundImage:'./assets/foreground.png',backgroundColor:palette.light.icon},
      usesCleartextTraffic: isDevelopment,
    },
  };
};
