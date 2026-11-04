import { describe, expect, it } from "vitest";
import { detectImage } from "./image-signature";

describe("detectImage", () => {
  it("reconnaît JPEG, PNG, WebP et GIF", () => {
    expect(detectImage(Buffer.from("ffd8ffe000104a464946", "hex"))?.extension).toBe("jpg");
    expect(detectImage(Buffer.from("89504e470d0a1a0a0000", "hex"))?.contentType).toBe("image/png");
    expect(detectImage(Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]))?.extension).toBe(
      "webp",
    );
    expect(detectImage(Buffer.from("GIF89a....."))?.extension).toBe("gif");
  });

  it("refuse un faux fichier image (texte, HTML, PDF, SVG)", () => {
    expect(detectImage(Buffer.from("ceci n'est pas une image"))).toBeNull();
    expect(detectImage(Buffer.from("<html><script>alert(1)</script></html>"))).toBeNull();
    expect(detectImage(Buffer.from("%PDF-1.7"))).toBeNull();
    expect(detectImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
  });

  it("refuse un tampon vide ou trop court", () => {
    expect(detectImage(Buffer.alloc(0))).toBeNull();
    expect(detectImage(Buffer.from("ffd8", "hex"))).toBeNull();
  });
});
