import { describe, expect, it } from "vitest";
import { slugifyProductName } from "@/lib/productSlug";

describe("slugifyProductName", () => {
  it("creates a URL-friendly slug", () => {
    expect(slugifyProductName("Wireless Headphones!")).toBe("wireless-headphones");
  });
});
