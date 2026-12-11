export function getPublicAppUrl() {
  const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  if (process.env.VERCEL_ENV === "preview" && productionHost) {
    return `https://${productionHost}`;
  }

  const configuredUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configuredUrl) return configuredUrl;

  return productionHost ? `https://${productionHost}` : undefined;
}
