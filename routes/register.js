const express = require('express');
const router  = express.Router();
const forge   = require('node-forge');
const fs      = require('fs');
const path    = require('path');

const DeviceCertificate = require('../models/DeviceCertificate');

// Read the CA files once when this module loads.
const caPrivateKey = forge.pki.privateKeyFromPem(
    fs.readFileSync(path.join(__dirname, '..', 'ca', 'ca-private-key.pem'), 'utf8')
);
const caCert = forge.pki.certificateFromPem(
    fs.readFileSync(path.join(__dirname, '..', 'ca', 'ca-certificate.pem'), 'utf8')
);

// Register a device and issue its certificate.
router.post('/register', async (req, res) => {
    try {
        const { device_id, role, public_key_b64 } = req.body;
        const normalizedDeviceId = typeof device_id === 'string' ? device_id.trim() : '';
        const normalizedRole = typeof role === 'string' ? role.trim() : '';
        const normalizedPublicKeyB64 = typeof public_key_b64 === 'string' ? public_key_b64.trim() : '';

        // Basic request validation.
        if (!normalizedDeviceId || !normalizedRole || !normalizedPublicKeyB64) {
            return res.status(400).json({
                error: 'device_id, role, and public_key_b64 are all required'
            });
        }

        if (!['patient', 'nurse'].includes(normalizedRole)) {
            return res.status(400).json({ error: 'role must be patient or nurse' });
        }

        // Reuse a still-valid cert if we already have one.
        const existing = await DeviceCertificate.findOne({
            device_id: normalizedDeviceId,
            is_revoked: false,
            expires_at: { $gt: new Date() }
        });

        if (existing) {
            console.log(`[REGISTER] Returning existing cert for: ${normalizedDeviceId}`);
            return res.json({
                certificate_pem: existing.certificate_pem,
                device_id: existing.device_id,
                role: existing.role,
                serial_number: existing.serial_number,
                issued_at: existing.issued_at,
                expires_at: existing.expires_at,
                reused: true,
                message: 'Existing valid certificate returned'
            });
        }

        // Turn the base64 payload back into a public key.
        let devicePublicKey;
        try {
            const publicKeyDer = Buffer.from(normalizedPublicKeyB64, 'base64');
            const publicKeyAsn1 = forge.asn1.fromDer(
                forge.util.createBuffer(publicKeyDer.toString('binary'))
            );
            devicePublicKey = forge.pki.publicKeyFromAsn1(publicKeyAsn1);
        } catch (e) {
            return res.status(400).json({ error: 'Invalid public_key_b64 — could not parse key' });
        }

        // Build the device certificate.
        const cert = forge.pki.createCertificate();
        cert.publicKey = devicePublicKey;

        const serial = Date.now().toString(16) +
            Math.floor(Math.random() * 0xFFFFFF).toString(16);
        cert.serialNumber = serial;

        const now    = new Date();
        const expiry = new Date();
        expiry.setFullYear(now.getFullYear() + 1);

        if (expiry.getDate() !== now.getDate()) {
            expiry.setDate(0); // last day of previous month
        }

        cert.validity.notBefore = now;
        cert.validity.notAfter  = expiry;

        cert.setSubject([
            { name: 'commonName',       value: normalizedDeviceId },
            { name: 'organizationName', value: normalizedRole     },
            { name: 'countryName',      value: 'IN'      }
        ]);

        cert.setIssuer(caCert.subject.attributes);

        cert.setExtensions([
            { name: 'basicConstraints', cA: false },
            { name: 'keyUsage', digitalSignature: true, keyEncipherment: true },
            { name: 'subjectKeyIdentifier' },
            {
                name: 'authorityKeyIdentifier',
                keyIdentifier: caCert.generateSubjectKeyIdentifier().getBytes()
            }
        ]);

        // Sign it with the CA key.
        cert.sign(caPrivateKey, forge.md.sha256.create());

        const certPem = forge.pki.certificateToPem(cert);

        // Save the latest certificate record.
        const savedRecord = await DeviceCertificate.findOneAndUpdate(
            { device_id: normalizedDeviceId },
            {
                device_id: normalizedDeviceId,
                role: normalizedRole,
                certificate_pem:   certPem,
                serial_number:     serial,
                issued_at:         now,
                expires_at:        expiry,
                is_revoked:        false,
                revoked_at:        null,
                revocation_reason: null
            },
            { upsert: true, new: true }
        );

        console.log(`[REGISTER] Certificate issued — device: ${normalizedDeviceId}, role: ${normalizedRole}`);
        res.json({
            certificate_pem: certPem,
            device_id: savedRecord.device_id,
            role: savedRecord.role,
            serial_number: savedRecord.serial_number,
            issued_at: savedRecord.issued_at,
            expires_at: savedRecord.expires_at,
            reused: false
        });

    } catch (err) {
        console.error('[REGISTER] Error:', err);
        res.status(500).json({ error: 'Certificate issuance failed', detail: err.message });
    }
});

// Check whether a device certificate is still usable.
router.get('/verify/:device_id', async (req, res) => {
    try {
        const record = await DeviceCertificate.findOne({
            device_id: req.params.device_id
        });

        if (!record) {
            return res.status(404).json({ valid: false, reason: 'Device not registered' });
        }

        if (record.is_revoked) {
            return res.json({ valid: false, reason: 'Certificate has been revoked' });
        }

        if (new Date() > record.expires_at) {
            return res.json({ valid: false, reason: 'Certificate has expired' });
        }

        console.log(`[VERIFY] Valid certificate confirmed for: ${req.params.device_id}`);
        res.json({ valid: true, role: record.role });

    } catch (err) {
        console.error('[VERIFY] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// Revoke a device certificate.
router.post('/revoke', async (req, res) => {
    try {
        const { device_id, reason } = req.body;

        if (!device_id) {
            return res.status(400).json({ error: 'device_id is required' });
        }

        const record = await DeviceCertificate.findOneAndUpdate(
            { device_id },
            {
                is_revoked:        true,
                revoked_at:        new Date(),
                revocation_reason: reason || 'No reason provided'
            },
            { new: true }
        );

        if (!record) {
            return res.status(404).json({ error: 'Device not found' });
        }

        console.log(`[REVOKE] Certificate revoked for: ${device_id}, reason: ${reason}`);
        res.json({ message: `Certificate revoked for ${device_id}` });

    } catch (err) {
        console.error('[REVOKE] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

// List registered devices without returning the full PEM blob.
router.get('/devices', async (req, res) => {
    try {
        const devices = await DeviceCertificate.find(
            {},
            { certificate_pem: 0 } // Leave out the PEM to keep the response smaller.
        ).sort({ createdAt: -1 });

        res.json({ count: devices.length, devices });

    } catch (err) {
        console.error('[DEVICES] Error:', err);
        res.status(500).json({ error: err.message });
    }
});

module.exports = router;
