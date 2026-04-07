const forge = require('node-forge');
const fs = require('fs');
const path = require('path');

const caDir = path.join(__dirname, '..', 'ca');

if (!fs.existsSync(caDir)) {
    fs.mkdirSync(caDir);
}

// Don't overwrite an existing CA by accident.
if (fs.existsSync(path.join(caDir, 'ca-private-key.pem'))) {
    console.log('CA already exists. Delete ca/ folder manually if you want to regenerate.');
    console.log('WARNING: Regenerating the CA invalidates ALL issued certificates.');
    process.exit(0);
}

console.log('Generating CA key pair (2048-bit RSA)...');
console.log('This takes a few seconds...\n');

const caKeys = forge.pki.rsa.generateKeyPair(2048);
const caCert = forge.pki.createCertificate();

caCert.publicKey = caKeys.publicKey;
caCert.serialNumber = '01';

caCert.validity.notBefore = new Date();
caCert.validity.notAfter = new Date();
caCert.validity.notAfter.setFullYear(
    caCert.validity.notBefore.getFullYear() + 10
);

caCert.setSubject([
    { name: 'commonName',       value: 'HealthSecure-TCA'  },
    { name: 'organizationName', value: 'DTU Research'  },
    { name: 'countryName',      value: 'IN'                }
]);

caCert.setIssuer(caCert.subject.attributes);

caCert.setExtensions([
    { name: 'basicConstraints', cA: true },
    { name: 'keyUsage', keyCertSign: true, cRLSign: true },
    { name: 'subjectKeyIdentifier' }
]);

caCert.sign(caKeys.privateKey, forge.md.sha256.create());

const caPrivKeyPem = forge.pki.privateKeyToPem(caKeys.privateKey);
const caCertPem    = forge.pki.certificateToPem(caCert);

fs.writeFileSync(path.join(caDir, 'ca-private-key.pem'), caPrivKeyPem);
fs.writeFileSync(path.join(caDir, 'ca-certificate.pem'), caCertPem);

console.log('CA generated successfully.\n');
console.log('Files created:');
console.log('  ca/ca-private-key.pem  <- SECRET. Never commit, never share.');
console.log('  ca/ca-certificate.pem  <- Public. Copy into Android app assets/.\n');
console.log('=== COPY THIS INTO YOUR ANDROID APP (assets/tca_certificate.pem) ===\n');
console.log(caCertPem);
console.log('====================================================================');
