import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import Razorpay from 'razorpay';

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;

if (!keyId || !keySecret) {
  throw new Error(
    'Razorpay credentials are not configured on the server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
  );
}

const configuredKeySecret = keySecret;
const razorpay = new Razorpay({
  key_id: keyId,
  key_secret: keySecret,
});

export const razorpayKeyId = keyId;

export function verifyRazorpayWebhookSignature(
  rawBody: string,
  suppliedSignature: string,
): boolean {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!webhookSecret || !/^[a-fA-F0-9]{64}$/.test(suppliedSignature)) {
    return false;
  }

  const expected = createHmac('sha256', webhookSecret)
    .update(rawBody, 'utf8')
    .digest();
  const supplied = Buffer.from(suppliedSignature, 'hex');

  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyRazorpaySignature(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  suppliedSignature: string,
): boolean {
  if (!/^[a-fA-F0-9]{64}$/.test(suppliedSignature)) {
    return false;
  }

  const expected = createHmac('sha256', configuredKeySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest();
  const supplied = Buffer.from(suppliedSignature, 'hex');

  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export default razorpay;
