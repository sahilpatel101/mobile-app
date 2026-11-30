/**
 * OpenStreetMap helpers. The embed page needs no API key; attribution is shown by the embed itself.
 * OSM's tile policy allows light, interactive use like this; heavy production traffic should move
 * to a commercial tile provider (see DEPLOYMENT_GUIDE).
 */
export function osmEmbedUrl(lat: number, lon: number, accuracyM = 50): string {
  // Bounding box roughly 3× the accuracy radius (min ~300 m) around the point.
  const span = Math.max(0.003, Math.min(0.05, (accuracyM * 3) / 111_000));
  const lonSpan = span / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const bbox = [lon - lonSpan, lat - span, lon + lonSpan, lat + span].map((n) => n.toFixed(6));
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox.join('%2C')}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
}

export function osmPageUrl(lat: number, lon: number): string {
  return `https://www.openstreetmap.org/?mlat=${lat.toFixed(6)}&mlon=${lon.toFixed(6)}#map=17/${lat.toFixed(6)}/${lon.toFixed(6)}`;
}
