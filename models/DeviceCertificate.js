const mongoose = require('mongoose');

const deviceCertificateSchema = new mongoose.Schema({

    device_id: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },

    role: {
        type: String,
        required: true,
        enum: ['patient', 'nurse']
    },

    certificate_pem: {
        type: String,
        required: true
    },

    serial_number: {
        type: String,
        required: true,
        unique: true
    },

    issued_at: {
        type: Date,
        required: true
    },

    expires_at: {
        type: Date,
        required: true
    },

    is_revoked: {
        type: Boolean,
        default: false,
        index: true
    },

    revoked_at: {
        type: Date,
        default: null
    },

    revocation_reason: {
        type: String,
        default: null
    }

}, { timestamps: false, versionKey: false });

module.exports = mongoose.model('DeviceCertificate', deviceCertificateSchema);
