const jwt = require('jsonwebtoken');
const pool = require('../db');

// AUTHENTICATION: who are you?
async function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'] || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Access denied: no token provided' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await pool.execute(
      'SELECT id, name, email, role FROM users WHERE id = ?', [payload.id]
    );
    if (!rows[0]) return res.status(401).json({ error: 'User no longer exists' });

    req.user = rows[0]; // role comes from the DB, not the token
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// AUTHORIZATION: what may you do?
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}

module.exports = { authenticateToken, requireRole };