import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.vioris.app',
  appName: 'Vioris',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    cleartext: true,
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#09090B',
  },
  android: {
    backgroundColor: '#09090B',
  },
};

export default config;
