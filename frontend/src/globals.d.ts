// Type declarations for modules without types

declare module 'react-dom/client' {
  export interface Root {
    render(children: React.ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element | DocumentFragment): Root;
  export function hydrateRoot(container: Element | DocumentFragment, children: React.ReactNode): Root;
}

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_API_BASE: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_SENTRY_DSN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
  // Vite reads the matching files into the build
  glob: (pattern: string, options: { query: string; import: string; eager: true }) => Record<string, unknown>;
}