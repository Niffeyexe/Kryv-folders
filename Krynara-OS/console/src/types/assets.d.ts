/// <reference types="vite/client" />

declare module '*.css';

declare module '*.mjs?url' {
  const assetUrl: string;
  export default assetUrl;
}

declare module '*.mp4' {
  const assetUrl: string;
  export default assetUrl;
}

declare module '*.mp3?inline' {
  const dataUrl: string;
  export default dataUrl;
}
