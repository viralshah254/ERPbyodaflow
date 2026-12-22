/**
 * A document id as one URL path segment, encoded exactly once.
 *
 * Route params from `useParams()` can still be URL-encoded (Sage/SFA ids such as
 * `org-sfa-…:sage:credit-note:767840` arrive as `…%3Asage%3A…`). Encoding that again
 * sends `%253A`, which the API cannot match, so the PDF/Excel/email calls 404.
 */
export function docIdPathSegment(id: string): string {
  let raw = id;
  try {
    raw = decodeURIComponent(id);
  } catch {
    // Not valid percent-encoding: treat as a raw id.
  }
  return encodeURIComponent(raw);
}
