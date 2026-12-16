export const clientEnv = {
  appName: process.env.NEXT_PUBLIC_APP_NAME || "Workforce360",
  apiUrl: (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, ""),
  apiV1Prefix: process.env.NEXT_PUBLIC_API_V1_PREFIX || "/api/v1",
} as const;

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${clientEnv.apiUrl}${clientEnv.apiV1Prefix}${normalizedPath}`;
}
