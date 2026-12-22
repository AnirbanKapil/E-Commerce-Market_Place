import { createHmac } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const keySecret = "vitest-only-razorpay-secret";
const orderId = "order_test_123";
const paymentId = "pay_test_456";

function createSignature(secret: string): string {
  return createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
}

describe("verifyRazorpaySignature", () => {
  let verifyRazorpaySignature: (
    razorpayOrderId: string,
    razorpayPaymentId: string,
    suppliedSignature: string,
  ) => boolean;

  beforeAll(async () => {
    vi.stubEnv("RAZORPAY_KEY_ID", "rzp_test_vitest");
    vi.stubEnv("RAZORPAY_KEY_SECRET", keySecret);
    ({ verifyRazorpaySignature } = await import("@/lib/razorpay"));
  });

  describe("verifyRazorpayWebhookSignature", () => {
    let verifyRazorpayWebhookSignature: (
      rawBody: string,
      suppliedSignature: string,
    ) => boolean;

    beforeAll(async () => {
      vi.stubEnv("RAZORPAY_WEBHOOK_SECRET", "vitest-only-webhook-secret");
      ({ verifyRazorpayWebhookSignature } = await import("@/lib/razorpay"));
    });

    afterAll(() => {
      vi.unstubAllEnvs();
    });

    it("verifies the signature against the exact raw request body", () => {
      const rawBody = '{"event":"payment.captured","payload":{}}';
      const signature = createHmac("sha256", "vitest-only-webhook-secret")
        .update(rawBody)
        .digest("hex");

      expect(verifyRazorpayWebhookSignature(rawBody, signature)).toBe(true);
    });

    it("rejects a signature for a modified body", () => {
      const signature = createHmac("sha256", "vitest-only-webhook-secret")
        .update('{"event":"payment.captured"}')
        .digest("hex");

      expect(
        verifyRazorpayWebhookSignature('{"event":"payment.failed"}', signature),
      ).toBe(false);
    });
  });

  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("returns true for the correct signature", () => {
    expect(verifyRazorpaySignature(orderId, paymentId, createSignature(keySecret))).toBe(true);
  });

  it("returns false for an incorrect signature", () => {
    const signature = createSignature(keySecret);
    const incorrectSignature = `${signature[0] === "0" ? "1" : "0"}${signature.slice(1)}`;

    expect(verifyRazorpaySignature(orderId, paymentId, incorrectSignature)).toBe(false);
  });

  it("returns false for an empty signature", () => {
    expect(verifyRazorpaySignature(orderId, paymentId, "")).toBe(false);
  });

  it("returns false for a malformed non-hex signature", () => {
    expect(verifyRazorpaySignature(orderId, paymentId, "g".repeat(64))).toBe(false);
  });

  it("returns false for a signature with an incorrect length", () => {
    expect(verifyRazorpaySignature(orderId, paymentId, "a".repeat(63))).toBe(false);
  });

  it("returns false for a signature generated with a different secret", () => {
    expect(
      verifyRazorpaySignature(orderId, paymentId, createSignature("different-test-secret")),
    ).toBe(false);
  });
});
