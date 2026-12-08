import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
  appId: 'com.deemona.nexus',
  appName: 'Deemona',
  webDir: 'dist',
  server: {
    url: 'https://nexus.deemona.com',
    cleartext: true
  },
  android: {
    allowMixedContent: true
  }
};
export default config;