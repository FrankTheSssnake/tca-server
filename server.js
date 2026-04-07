require('dotenv').config();

const express  = require('express');
const mongoose = require('mongoose');
const path     = require('path');
const fs       = require('fs');

const app = express();
app.use(express.json());

// Make sure the CA files are there before we boot.
const caKeyPath = path.join(__dirname, 'ca', 'ca-private-key.pem');
const caCertPath = path.join(__dirname, 'ca', 'ca-certificate.pem');

if (!fs.existsSync(caKeyPath) || !fs.existsSync(caCertPath)) {
    console.error('ERROR: CA files not found.');
    console.error('Run this first: npm run generate-ca');
    process.exit(1);
}

// Connect to MongoDB.
mongoose.connect(process.env.MONGODB_URI)
    .then(() => console.log('[DB] Connected to MongoDB Atlas'))
    .catch(err => {
        console.error('[DB] Connection failed:', err.message);
        process.exit(1);
    });

app.use('/api', require('./routes/register'));

// Simple health check.
app.get('/', (req, res) => {
    res.json({
        status: 'HealthSecure TCA running',
        time:   new Date().toISOString()
    });
});

// Fallback for unknown routes.
app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// Start the server.
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`[SERVER] TCA running on http://localhost:${PORT}`);
    console.log('\nAvailable endpoints:');
    console.log(`  POST   http://localhost:${PORT}/api/register`);
    console.log(`  GET    http://localhost:${PORT}/api/verify/:device_id`);
    console.log(`  POST   http://localhost:${PORT}/api/revoke`);
    console.log(`  GET    http://localhost:${PORT}/api/devices`);
});
