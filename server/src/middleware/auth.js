const admin = require('firebase-admin');
const { ensureUser } = require('../db/store');

const isClockSkewError = (error) => {
    const msg = String(error?.message || '').toLowerCase();
    return msg.includes('iat') || msg.includes('too early') || msg.includes('future');
};

const verifyTokenWithClockTolerance = async (token) => {
    try {
        return await admin.auth().verifyIdToken(token);
    } catch (error) {
        if (isClockSkewError(error)) {
            await new Promise(resolve => setTimeout(resolve, 1100));
            return admin.auth().verifyIdToken(token);
        }
        throw error;
    }
};

/**
 * Firebase Authentication Middleware
 * Verifies the Firebase ID Token sent in the Authorization header.
 */
const auth = async (req, res, next) => {
    const authHeader = req.headers['authorization'];

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized: Missing or invalid Authorization header' });
    }

    const token = authHeader.split(' ')[1];

    try {
        const decodedToken = await verifyTokenWithClockTolerance(token);

        const email = decodedToken.email || '';
        const userData = {
            id: decodedToken.uid,
            name: decodedToken.name || (email ? email.split('@')[0] : 'User'),
            email,
            picture: decodedToken.picture || ''
        };

        // Synchronize user data with Firestore
        await ensureUser(userData);

        req.user = userData;
        next();
    } catch (error) {
        console.error('Token verification failed:', error);
        return res.status(401).json({ error: 'Unauthorized: Invalid ID Token' });
    }
};

module.exports = auth;
