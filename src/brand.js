export const BRAND_WHITE_PATH = "M17.8 21.5H50.5C71.6 21.5 83.2 33.4 83.2 50C83.2 66.6 71.6 78.5 50.5 78.5H14.8L33.8 52H59.4L48.6 64.6H57.6C60.6 64.6 63.3 63.3 65.2 61.1L74.8 50L65.2 38.9C63.3 36.7 60.6 35.4 57.6 35.4H29.6L17.8 21.5Z";
export const BRAND_BLUE_PATH = "M48.6 35.4H57.6C60.6 35.4 63.3 36.7 65.2 38.9L74.8 50L65.2 61.1C63.3 63.3 60.6 64.6 57.6 64.6H48.6L60.2 50L48.6 35.4Z";

export function brandSvg(size = 24) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100" fill="none" aria-hidden="true"><rect width="100" height="100" rx="23" fill="#08090D"/><path fill="#FFFFFF" d="${BRAND_WHITE_PATH}"/><path fill="#527DD3" d="${BRAND_BLUE_PATH}"/></svg>`;
}

export const brandFaviconUri = `data:image/svg+xml,${encodeURIComponent(brandSvg(64))}`;
