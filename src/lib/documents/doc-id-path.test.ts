import { describe, expect, it } from "vitest";
import { docIdPathSegment } from "./doc-id-path";

describe("docIdPathSegment", () => {
  it("encodes a raw Sage id once", () => {
    expect(docIdPathSegment("org-sfa-1:sage:credit-note:767840")).toBe("org-sfa-1%3Asage%3Acredit-note%3A767840");
  });
  it("does not double-encode an already-encoded route param", () => {
    expect(docIdPathSegment("org-sfa-1%3Asage%3Acredit-note%3A767840")).toBe("org-sfa-1%3Asage%3Acredit-note%3A767840");
  });
  it("leaves plain object ids alone and survives bad encoding", () => {
    expect(docIdPathSegment("6a890b7765042fb41c9d89a6")).toBe("6a890b7765042fb41c9d89a6");
    expect(docIdPathSegment("100%")).toBe("100%25");
  });
});
