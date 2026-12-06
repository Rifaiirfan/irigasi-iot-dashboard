import crypto from "node:crypto";

export function verifyDeviceApiKey(request: Request): boolean {
  const expected = process.env.DEVICE_API_KEY;
  const provided = request.headers.get("x-api-key");

  if (!expected || !provided) {
    return false;
  }

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}
