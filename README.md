# tca-server

Certificate Authority for the NFC nursing system. Issues RSA-2048 X.509 certificates to patient and nurse devices so they can authenticate each other during NFC transfers without hardcoded keys.

## Setup

```bash
npm install

# 1. Generate the CA key pair (run once — do not regenerate after devices are registered)
npm run generate-ca
# Outputs: ca/ca-private-key.pem (secret) and ca/ca-certificate.pem (public)

# 2. Copy the public cert into both Android apps
cp ca/ca-certificate.pem ../NursingDevice/app/src/main/assets/tca_certificate.pem
cp ca/ca-certificate.pem ../Aggregator/app/src/main/assets/tca_certificate.pem

# 3. Set env and start
cp .env.example .env   # set MONGODB_URI
npm start
```

**.env**
```
MONGODB_URI=mongodb+srv://<user>:<pass>@<cluster>.mongodb.net/tca
PORT=3000
```

## API

```
POST /api/register              { device_id, role, public_key_b64 }
GET  /api/verify/:device_id     → { valid, role }
POST /api/revoke                { device_id, reason }
GET  /api/devices
GET  /                          health check
```

**Register** — device generates an RSA key pair, sends the public key (base64 DER). TCA signs it and returns a PEM certificate valid for 1 year. Re-registering a device with a valid cert returns the existing cert.

`role` must be `nurse` or `patient`.

## Integration (Android side — not yet implemented)

On first launch, each Android app should:
1. Generate an RSA-2048 key pair → store private key in Android Keystore
2. Call `POST /api/register` with the public key
3. Store the returned `certificate_pem` locally
4. During NFC auth, send the certificate instead of the hardcoded key from `CryptoUtils.kt`
5. Verify the peer's certificate against the embedded `tca_certificate.pem`

The `ca/ca-private-key.pem` never leaves this server.

