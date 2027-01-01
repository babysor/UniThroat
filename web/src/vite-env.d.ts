/// <reference types="vite/client" />
declare const __UT_DATA_VERSIONS__: Record<string, string> | undefined;
declare const __UT_ASSET_VERSIONS__: Record<string, string> | undefined;

declare module "virtual:year-end/*" {
  const tracks: import("./year-end/songs.ts").Mix;
  export default tracks;
}
