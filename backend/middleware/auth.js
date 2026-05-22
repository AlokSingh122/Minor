const jwt = require('jsonwebtoken');
const db = require('../config/db');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    // Debug logging
    console.log('[AUTH] Request to:', req.method, req.originalUrl);
    console.log('[AUTH] Authorization header:', authHeader ? 'Present' : 'Missing');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      console.log('[AUTH] No token provided - returning 401');
      return res.status(401).json({ success: false, message: 'Access denied. No token provided.' });
    }

    const token = authHeader.split(' ')[1];
    console.log('[AUTH] Token received, verifying...');
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    console.log('[AUTH] Token verified for userId:', decoded.userId, 'role:', decoded.role);

    const [rows] = await db.execute(
      'SELECT user_id, name, email, role, is_active FROM users WHERE user_id = ?',
      [decoded.userId]
    );

    if (!rows.length) {
      console.log('[AUTH] User not found in database');
      return res.status(401).json({ success: false, message: 'User not found.' });
    }
    
    if (!rows[0].is_active) {
      console.log('[AUTH] User account is deactivated');
      return res.status(401).json({ success: false, message: 'Account deactivated. Contact admin.' });
    }

    req.user = rows[0];
    console.log('[AUTH] Authentication successful for:', req.user.email);
    next();
  } catch (err) {
    console.error('[AUTH] Error:', err.message);
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, message: 'Token expired. Please login again.' });
    }
    if (err.name === 'JsonWebTokenError') {
      return res.status(401).json({ success: false, message: 'Invalid token.' });
    }
    return res.status(401).json({ success: false, message: 'Authentication failed.' });
  }
};

const authorize = (...roles) => {
  return (req, res, next) => {
    console.log('[AUTH] Authorization check - User role:', req.user.role, 'Required roles:', roles);
    if (!roles.includes(req.user.role)) {
      console.log('[AUTH] Access forbidden - insufficient permissions');
      return res.status(403).json({ success: false, message: 'Access forbidden. Insufficient permissions.' });
    }
    console.log('[AUTH] Authorization successful');
    next();
  };
};

module.exports = { authenticate, authorize };