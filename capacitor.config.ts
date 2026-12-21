import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'pl.dorosz.pianotrainer',
  appName: 'PianoTrainer',
  webDir: 'dist',
  backgroundColor: '#000000',
  ios: { contentInset: 'never', scrollEnabled: false },
};

export default config;
