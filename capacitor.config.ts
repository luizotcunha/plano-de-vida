import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.planodevida.app',
  appName: 'Plano de Vida',
  webDir: 'dist/android/browser',
  android: {
    // Dados do app ficam no aparelho; não permitir backup automático do WebView.
    allowMixedContent: false,
  },
  plugins: {
    FirebaseAuthentication: {
      // Login nativo do Google; a credencial é repassada ao SDK web.
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
};

export default config;
