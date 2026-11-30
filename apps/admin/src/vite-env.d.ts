// Vite's ImportMetaEnv gives an unknown key the type `any` by default; this option turns that off
// (rule 3)
interface ViteTypeOptions {
  strictImportMetaEnv: unknown;
}

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  // Step 23b.7: the marketing website, for Publish's preview link. Unset until step 23c
  readonly VITE_WEBSITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
