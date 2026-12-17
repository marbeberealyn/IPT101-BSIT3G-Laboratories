require('dotenv').config();
const express = require('express');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { authenticateToken, requireRole } = require('./middleware/auth');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

const ROLES = ['user', 'admin'];

async function findUser(id) {
  const [rows] = await pool.execute(
    'SELECT id, name, email, role, created_at FROM users WHERE id = ?', [id]
  );
  return rows[0];
}

// ===== AUTH =====
app.post('/api/register', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'name, email and password are required' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [name, email, hash, 'user']
    );
    res.status(201).json(await findUser(result.insertId));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'email and password are required' });

  const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
  const user = rows[0];
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = jwt.sign(
    { id: user.id, role: user.role, name: user.name },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  await pool.execute('INSERT INTO login_logs (user_id) VALUES (?)', [user.id]);
  res.json({
    token, role: user.role, name: user.name,
    redirectTo: user.role === 'admin' ? '/admin.html' : '/user.html'
  });
});

// ===== USERS =====
app.get('/api/users/me', authenticateToken, (req, res) => res.json(req.user));

app.get('/api/users', authenticateToken, requireRole('admin'), async (req, res) => {
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 100);
  const offset = (page - 1) * limit;
  const [rows] = await pool.query(
    'SELECT id, name, email, role, created_at FROM users ORDER BY id LIMIT ? OFFSET ?',
    [limit, offset]
  );
  res.json(rows);
});

app.get('/api/users/:id', authenticateToken, async (req, res) => {
  if (req.user.role !== 'admin' && req.user.id !== Number(req.params.id)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const user = await findUser(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

app.put('/api/users/:id', authenticateToken, async (req, res) => {
  const isAdmin = req.user.role === 'admin';
  if (!isAdmin && req.user.id !== Number(req.params.id)) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const body = req.body || {};
  if (!isAdmin && body.role !== undefined) {
    return res.status(403).json({ error: 'You cannot change your role' });
  }

  // Whitelist: only these columns can ever be updated
  const allowed = isAdmin ? ['name', 'email', 'role'] : ['name', 'email'];
  const fields = allowed.filter((f) => body[f] !== undefined);
  if (!fields.length) return res.status(400).json({ error: 'Nothing to update' });
  if (fields.some((f) => typeof body[f] !== 'string' || !body[f].trim())) {
    return res.status(400).json({ error: 'Fields must be non-empty text' });
  }
  if (fields.includes('role') && !ROLES.includes(body.role)) {
    return res.status(400).json({ error: 'role must be user or admin' });
  }
  if (!(await findUser(req.params.id))) return res.status(404).json({ error: 'User not found' });

  try {
    await pool.execute(
      `UPDATE users SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      [...fields.map((f) => body[f].trim()), req.params.id]
    );
    res.json(await findUser(req.params.id));
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Email already exists' });
    throw err;
  }
});

app.patch('/api/users/:id/role', authenticateToken, requireRole('admin'), async (req, res) => {
  const { role } = req.body || {};
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'role must be user or admin' });
  if (!(await findUser(req.params.id))) return res.status(404).json({ error: 'User not found' });
  await pool.execute('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
  res.json(await findUser(req.params.id));
});

app.delete('/api/users/:id', authenticateToken, requireRole('admin'), async (req, res) => {
  const target = await findUser(req.params.id);
  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }
  if (target.role === 'admin') {
    const [[{ total }]] = await pool.execute("SELECT COUNT(*) AS total FROM users WHERE role = 'admin'");
    if (total <= 1) return res.status(400).json({ error: 'Cannot delete the last admin' });
  }
  await pool.execute('DELETE FROM users WHERE id = ?', [target.id]);
  res.status(204).send();
});

// ===== LOGIN LOGS & ANNOUNCEMENTS =====
app.get('/api/login-logs', authenticateToken, requireRole('admin'), async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT l.id, u.name, u.email, l.login_time
     FROM login_logs l JOIN users u ON u.id = l.user_id
     ORDER BY l.login_time DESC, l.id DESC`
  );
  res.json(rows);
});

app.post('/api/announcements', authenticateToken, requireRole('admin'), async (req, res) => {
  const { message } = req.body || {};
  if (typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }
  const [result] = await pool.execute('INSERT INTO announcements (message) VALUES (?)', [message.trim()]);
  const [rows] = await pool.execute('SELECT * FROM announcements WHERE id = ?', [result.insertId]);
  res.status(201).json(rows[0]);
});

app.get('/api/announcements', authenticateToken, async (req, res) => {
  const [rows] = await pool.execute('SELECT * FROM announcements ORDER BY id DESC');
  res.json(rows);
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(process.env.PORT, () => console.log(`Server running on port ${process.env.PORT}`));