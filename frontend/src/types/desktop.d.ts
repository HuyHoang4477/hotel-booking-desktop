export {};
declare global {
  interface Window {
    desktop?: {
      getInfo(): Promise<{version: string; backendUrl: string; platform: string}>;
      saveBackend(url: string): Promise<{restartRequired: boolean}>;
      restart(): Promise<void>;
      print(): Promise<{success: boolean; message: string}>;
      savePdf(): Promise<{cancelled: boolean; path?: string}>;
      openPayment(url: string): Promise<void>;
    };
  }
}
