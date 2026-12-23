import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest();

// Just enough CBOR for a "none" attestation and an ES256 public key.
function head(major: number, value: number) {
    if (value < 24) return Buffer.from([(major << 5) | value]);
    if (value < 256) return Buffer.from([(major << 5) | 24, value]);
    return Buffer.from([(major << 5) | 25, value >> 8, value & 255]);
}
const int = (value: number) => (value < 0 ? head(1, -1 - value) : head(0, value));
const bytes = (value: Buffer) => Buffer.concat([head(2, value.length), value]);
const text = (value: string) => Buffer.concat([head(3, value.length), Buffer.from(value)]);
const map = (...entries: [Buffer, Buffer][]) => Buffer.concat([head(5, entries.length), ...entries.flat()]);

/** Software WebAuthn authenticator holding one ES256 passkey. */
export class TestPasskey {
    private readonly id = randomBytes(16);
    private readonly keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
    private counter = 0;

    constructor(private readonly origin: string) {}

    private clientData(type: string, challenge: string) {
        return Buffer.from(JSON.stringify({ type, challenge, origin: this.origin, crossOrigin: false }));
    }

    private authenticatorData(flags: number) {
        const counter = Buffer.alloc(4);
        counter.writeUInt32BE(++this.counter);
        return Buffer.concat([sha256(new URL(this.origin).hostname), Buffer.from([flags]), counter]);
    }

    private credential(response: Record<string, string | string[]>) {
        const id = this.id.toString("base64url");
        return { id, rawId: id, type: "public-key", clientExtensionResults: {}, response };
    }

    register(challenge: string) {
        const jwk = this.keys.publicKey.export({ format: "jwk" });
        const publicKey = map(
            [int(1), int(2)], [int(3), int(-7)], [int(-1), int(1)],
            [int(-2), bytes(Buffer.from(jwk.x!, "base64url"))], [int(-3), bytes(Buffer.from(jwk.y!, "base64url"))],
        );
        const idLength = Buffer.from([0, this.id.length]);
        // User present and verified, attested credential data included.
        const authData = Buffer.concat([this.authenticatorData(0x45), Buffer.alloc(16), idLength, this.id, publicKey]);
        const attestation = map([text("fmt"), text("none")], [text("attStmt"), map()], [text("authData"), bytes(authData)]);
        return this.credential({
            clientDataJSON: this.clientData("webauthn.create", challenge).toString("base64url"),
            attestationObject: attestation.toString("base64url"),
            transports: ["internal"],
        });
    }

    authenticate(challenge: string, { userVerified = true } = {}) {
        const clientData = this.clientData("webauthn.get", challenge);
        const authData = this.authenticatorData(userVerified ? 0x05 : 0x01);
        const signature = sign("sha256", Buffer.concat([authData, sha256(clientData)]), this.keys.privateKey);
        return this.credential({
            clientDataJSON: clientData.toString("base64url"),
            authenticatorData: authData.toString("base64url"),
            signature: signature.toString("base64url"),
        });
    }
}
