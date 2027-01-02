import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from "node:crypto"

export interface VapidKeys {
  publicKey: string // base64url, uncompressed P-256 point
  privateKey: string // base64url, 32 bytes
}

const hkdf = (secret: Buffer, salt: Buffer, info: Buffer, length: number) =>
  Buffer.from(hkdfSync("sha256", secret, salt, info, length))

export function createVapidKeys(): VapidKeys {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return {
    publicKey: ecdh.getPublicKey("base64url"),
    // Node drops leading zero bytes, and the signing key needs all 32.
    privateKey: Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32).toString("base64url"),
  }
}

/** Web Push message encryption (RFC 8291, aes128gcm), so only the customer's phone can read it. */
export function encryptPush(message: string, p256dh: string, auth: string): Buffer {
  const phoneKey = Buffer.from(p256dh, "base64url")
  const ecdh = createECDH("prime256v1")
  const ourKey = ecdh.generateKeys()
  const shared = ecdh.computeSecret(phoneKey)
  const salt = randomBytes(16)

  const secret = hkdf(shared, Buffer.from(auth, "base64url"), Buffer.concat([Buffer.from("WebPush: info\0"), phoneKey, ourKey]), 32)
  const cipher = createCipheriv(
    "aes-128-gcm",
    hkdf(secret, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16),
    hkdf(secret, salt, Buffer.from("Content-Encoding: nonce\0"), 12),
  )
  const body = Buffer.concat([cipher.update(message, "utf8"), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])

  const recordSize = Buffer.alloc(4)
  recordSize.writeUInt32BE(4096)
  return Buffer.concat([salt, recordSize, Buffer.from([ourKey.length]), ourKey, body])
}

/** Proves to Apple/Google that the message comes from Sheba's server (RFC 8292). */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, subject: string): string {
  const point = Buffer.from(keys.publicKey, "base64url")
  const key = createPrivateKey({
    format: "jwk",
    key: {
      kty: "EC",
      crv: "P-256",
      x: point.subarray(1, 33).toString("base64url"),
      y: point.subarray(33, 65).toString("base64url"),
      d: keys.privateKey,
    },
  })
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url")
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60, sub: subject }
  const unsigned = `${encode({ typ: "JWT", alg: "ES256" })}.${encode(claims)}`
  const signature = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" }).toString("base64url")
  return `vapid t=${unsigned}.${signature}, k=${keys.publicKey}`
}
