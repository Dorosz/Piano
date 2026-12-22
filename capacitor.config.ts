import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pl.dorosz.pianotrainer',
  appName: 'Doroszowe Melodie',
  webDir: 'dist',
  backgroundColor: '#000000',
  ios: { contentInset: 'never', scrollEnabled: false },
  plugins: { SystemBars: { hidden: true } },
};

export default config;
