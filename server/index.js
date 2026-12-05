const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

});

server/index.js = "server/index.js"
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
 = Get-Content server/index.js -Raw
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
 = const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
 -replace 'const PORT = 4000;', 'const PORT = process.env.PORT || 4000;'
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
 = const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json({ limit: '15mb' }));

const dbPath = path.join(__dirname, 'ethiopius.sqlite');
const db = new sqlite3.Database(dbPath);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, key] = stored.split(':');
  const hashBuffer = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(key, 'hex');
  if (hashBuffer.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(hashBuffer, keyBuffer);
}

function createToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function parseToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto
    .createHmac('sha256', process.env.JWT_SECRET || 'ethiopius-local-secret-key')
    .update(payload)
    .digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

function normalizeSqlParams(params) {
  if (!Array.isArray(params)) return [];
  return params.map((p) => (p === undefined ? null : p));
}

function runAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.run(sql, safeParams, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.get(sql, safeParams, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  const safeParams = normalizeSqlParams(params);
  return new Promise((resolve, reject) => {
    db.all(sql, safeParams, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

const fs = require('fs');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    return res.json({ ok: true, url: `/uploads/${uniqueName}` });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

async function initDatabase() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS productions (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      venue TEXT NOT NULL,
      date TEXT NOT NULL,
      price INTEGER NOT NULL DEFAULT 150,
      description TEXT NOT NULL DEFAULT '',
      image TEXT NOT NULL DEFAULT '',
      rows_count INTEGER NOT NULL DEFAULT 5,
      cols_count INTEGER NOT NULL DEFAULT 8,
      blocked_seats_json TEXT NOT NULL DEFAULT '[]',
      seats_status_json TEXT NOT NULL DEFAULT '{}'
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      production_id TEXT NOT NULL,
      production_title TEXT NOT NULL,
      user_id INTEGER,
      customer_name TEXT NOT NULL,
      customer_email TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      seats_json TEXT NOT NULL,
      total_amount INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      tagline TEXT NOT NULL,
      about_text TEXT NOT NULL
    )
  `);

  await runAsync(
    `INSERT OR IGNORE INTO school_settings (id, name, tagline, about_text) VALUES (1, ?, ?, ?)`,
    [
      '??????? — ????? ??????',
      '??? ????? ?????? ?????? ???????? ????? ????',
      '??????? ????? ?????? ?????? ?? ????? ?????? ??????? ?????? ????? ???????? ????? ????? ?????? ??????? ???? ????? ??? ??? ???? ????.'
    ]
  );

  await runAsync(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )
  `);
  await runAsync(`
    CREATE TABLE IF NOT EXISTS pages_content (
      slug TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT ''
    )
  `);
  const defaultAdminEmail = 'admin@ethiopius.theatre';
  const existingAdmin = await getAsync(`SELECT id FROM users WHERE email = ?`, [defaultAdminEmail]);
  if (!existingAdmin) {
    await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'admin', ?)`,
      [
        '???? ??????',
        defaultAdminEmail,
        hashPassword('Admin@123'),
        new Date().toISOString()
      ]
    );
  }

  const prodCount = await getAsync(`SELECT COUNT(*) AS cnt FROM productions`);
  if (!prodCount || prodCount.cnt === 0) {
    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-1',
        '???? ?? ????????',
        '?????? ??????? — ???? ??????? ??????',
        '?????? 18 ?????? 2026 — 8:00 ?',
        150,
        '??? ????? ?????? ???? ?? ???? ???????? ??? ?????? ???? ??????? ???????.',
        'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80',
        6,
        10,
        '[]',
        JSON.stringify({ 'R1-C3': 'paid', 'R1-C4': 'paid', 'R2-C5': 'pending', 'R2-C6': 'pending' })
      ]
    );

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'prod-2',
        '????? ??????',
        '???? ????????? — ?????? ????',
        '????? 26 ?????? 2026 — 7:00 ?',
        120,
        '????? ?????? ????? ???? ??? ?????? ?????? ?????? ?????? ??? ???? ???? ?????? ?????.',
        'https://images.unsplash.com/photo-1503095396549-807759245b35?auto=format&fit=crop&w=900&q=80',
        4,
        8,
        '[]',
        JSON.stringify({ 'R1-C1': 'paid', 'R1-C2': 'paid' })
      ]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'bk-101',
        'prod-1',
        '???? ?? ????????',
        null,
        '???? ?????',
        'sara@example.com',
        '01012345678',
        JSON.stringify(['R2-C5', 'R2-C6']),
        300,
        'pending',
        '2026-12-01 19:20'
      ]
    );
  }
}

function mapProductionRow(row) {
  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    date: row.date,
    price: row.price,
    description: row.description,
    image: row.image,
    seatConfig: {
      rows: row.rows_count,
      cols: row.cols_count,
      blockedSeats: JSON.parse(row.blocked_seats_json || '[]')
    },
    seatsStatus: JSON.parse(row.seats_status_json || '{}')
  };
}

function mapBookingRow(row) {
  return {
    id: row.id,
    productionId: row.production_id,
    productionTitle: row.production_title,
    userId: row.user_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    seats: JSON.parse(row.seats_json || '[]'),
    totalAmount: row.total_amount,
    status: row.status,
    createdAt: row.created_at
  };
}

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (name || '').trim();
    if (!cleanName || !cleanEmail || !password || password.length < 6) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????? ??????????? ????? ???? (6 ???? ??? ?????).' });
    }

    const exists = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (exists) {
      return res.status(409).json({ ok: false, message: '??? ?????? ?????????? ???? ??????.' });
    }

    const result = await runAsync(
      `INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, 'user', ?)`,
      [cleanName, cleanEmail, hashPassword(password), new Date().toISOString()]
    );

    const user = { id: result.lastID, name: cleanName, email: cleanEmail, role: 'user' };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ?? ????? ??????.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      return res.status(400).json({ ok: false, message: '???? ????? ?????? ?????????? ????? ??????.' });
    }

    const userRow = await getAsync(
      `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`,
      [cleanEmail]
    );
    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      return res.status(401).json({ ok: false, message: '?????? ?????????? ?? ???? ?????? ??? ?????.' });
    }

    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role
    };
    const token = createToken(user);
    return res.json({ ok: true, token, user });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ????? ????? ??????.' });
  }
});

app.get('/api/auth/me', async (req, res) => {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.json({ ok: true, user: null });
  }
  const fresh = await getAsync(
    `SELECT id, name, email, role FROM users WHERE id = ?`,
    [tokenUser.id]
  );
  return res.json({ ok: true, user: fresh || null });
});

app.get('/api/site-data', async (req, res) => {
  try {
    const settingsRow = await getAsync(`SELECT name, tagline, about_text FROM school_settings WHERE id = 1`);
    const prodRows = await allAsync(`SELECT * FROM productions`);
    return res.json({
      ok: true,
      schoolInfo: settingsRow
        ? {
            name: settingsRow.name,
            tagline: settingsRow.tagline,
            aboutText: settingsRow.about_text
          }
        : {
            name: '??????? — ????? ??????',
            tagline: '??? ????? ?????? ?????? ???????? ????? ????',
            aboutText: ''
          },
      productions: prodRows.map(mapProductionRow)
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ??????.' });
  }
});

app.post('/api/bookings', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ??????? ????? ?????? ????? ?????? ?????.' });
    }

    const { productionId, customerName, customerPhone, selectedSeats } = req.body || {};
    if (!customerName || !customerName.trim() || !customerPhone || !customerPhone.trim()) {
      return res.status(400).json({ ok: false, message: '???? ????? ????? ???? ??????.' });
    }
    if (!Array.isArray(selectedSeats) || selectedSeats.length === 0) {
      return res.status(400).json({ ok: false, message: '???? ?????? ???? ???? ??? ?????.' });
    }

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [productionId]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    const blocked = JSON.parse(prodRow.blocked_seats_json || '[]');
    for (const seat of selectedSeats) {
      if (blocked.includes(seat) || seatsStatus[seat] === 'pending' || seatsStatus[seat] === 'paid') {
        return res.status(409).json({ ok: false, message: `?????? ${seat} ??? ???? ??????.` });
      }
      seatsStatus[seat] = 'pending';
    }

    const bookingId = 'bk-' + Date.now();
    const totalAmount = selectedSeats.length * (Number(prodRow.price) || 0);
    const createdAt = new Date().toLocaleString('ar-EG');

    await runAsync(
      `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
      [JSON.stringify(seatsStatus), prodRow.id]
    );

    await runAsync(
      `INSERT INTO bookings (id, production_id, production_title, user_id, customer_name, customer_email, customer_phone, seats_json, total_amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        bookingId,
        prodRow.id,
        prodRow.title,
        authUser.id,
        customerName.trim(),
        authUser.email,
        customerPhone.trim(),
        JSON.stringify(selectedSeats),
        totalAmount,
        createdAt
      ]
    );

    return res.json({
      ok: true,
      booking: {
        id: bookingId,
        productionId: prodRow.id,
        productionTitle: prodRow.title,
        userId: authUser.id,
        customerName: customerName.trim(),
        customerEmail: authUser.email,
        customerPhone: customerPhone.trim(),
        seats: selectedSeats,
        totalAmount,
        status: 'pending',
        createdAt
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ?????.' });
  }
});

async function requireAdmin(req, res, next) {
  const tokenUser = parseToken(req);
  if (!tokenUser) {
    return res.status(401).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
  const freshUser = await getAsync(`SELECT id, email, name, role FROM users WHERE id = ?`, [tokenUser.id]);
  if (!freshUser || freshUser.role !== 'admin') {
    return res.status(403).json({ ok: false, message: '??? ?????? ??? ???? ?? ????? ???? ???? ??????.' });
  }
  req.adminUser = freshUser;
  next();
}

app.get('/api/admin/overview', requireAdmin, async (req, res) => {
  try {
    const bookingsRows = await allAsync(`SELECT * FROM bookings ORDER BY created_at DESC`);
    const usersRows = await allAsync(`SELECT id, name, email, role, created_at FROM users ORDER BY id ASC`);
    return res.json({
      ok: true,
      bookings: bookingsRows.map(mapBookingRow),
      users: usersRows
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???? ???????.' });
  }
});

app.post('/api/admin/users/role', requireAdmin, async (req, res) => {
  try {
    const { email, role } = req.body || {};
    const cleanEmail = (email || '').trim().toLowerCase();
    const nextRole = role === 'admin' ? 'admin' : 'user';
    const user = await getAsync(`SELECT id FROM users WHERE email = ?`, [cleanEmail]);
    if (!user) {
      return res.status(404).json({ ok: false, message: '??? ???????? ?? ???? ?????? ???. ???? ??? ????? ???? ??????? ????????? ?????.' });
    }
    await runAsync(`UPDATE users SET role = ? WHERE id = ?`, [nextRole, user.id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ????????.' });
  }
});


app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const target = await getAsync(`SELECT id, email, role FROM users WHERE id = ?`, [id]);
    if (!target) {
      return res.status(404).json({ ok: false, message: '\u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645 \u063a\u064a\u0631 \u0645\u0648\u062c\u0648\u062f.' });
    }
    if (String(target.email || '').toLowerCase() === 'admin@ethiopius.theatre') {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628 \u0645\u062f\u064a\u0631 \u0627\u0644\u0646\u0638\u0627\u0645 \u0627\u0644\u0623\u0633\u0627\u0633\u064a.' });
    }
    if (req.adminUser && String(req.adminUser.id) === String(target.id)) {
      return res.status(400).json({ ok: false, message: '\u0644\u0627 \u064a\u0645\u0643\u0646\u0643 \u062d\u0630\u0641 \u062d\u0633\u0627\u0628\u0643 \u0627\u0644\u062d\u0627\u0644\u064a \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644.' });
    }
    await runAsync(`DELETE FROM users WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '\u062a\u0639\u0630\u0631 \u062d\u0630\u0641 \u0627\u0644\u0645\u0633\u062a\u062e\u062f\u0645.' });
  }
});

app.post('/api/admin/productions', requireAdmin, async (req, res) => {
  try {
    const { title, venue, date, price, description, image, rows, cols } = req.body || {};
    if (!title || !venue || !date) {
      return res.status(400).json({ ok: false, message: '???? ????? ??? ?????? ??????? ???????.' });
    }
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));
    const id = 'prod-' + Date.now();
    const imgUrl =
      (image && image.trim()) ||
      'https://images.unsplash.com/photo-1507924538820-ede94a04019d?auto=format&fit=crop&w=900&q=80';

    await runAsync(
      `INSERT INTO productions (id, title, venue, date, price, description, image, rows_count, cols_count, blocked_seats_json, seats_status_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '{}')`,
      [id, title.trim(), venue.trim(), date.trim(), Number(price) || 0, (description || '').trim(), imgUrl, cleanRows, cleanCols]
    );

    return res.json({
      ok: true,
      production: {
        id,
        title: title.trim(),
        venue: venue.trim(),
        date: date.trim(),
        price: Number(price) || 0,
        description: (description || '').trim(),
        image: imgUrl,
        seatConfig: { rows: cleanRows, cols: cleanCols, blockedSeats: [] },
        seatsStatus: {}
      }
    });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/productions/:id/seats', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { rows, cols } = req.body || {};
    const cleanRows = Math.max(1, Math.min(20, Number(rows) || 5));
    const cleanCols = Math.max(1, Math.min(24, Number(cols) || 8));

    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!prodRow) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
    Object.keys(seatsStatus).forEach((code) => {
      const m = /^R(\d+)-C(\d+)$/.exec(code);
      if (m && (Number(m[1]) > cleanRows || Number(m[2]) > cleanCols)) {
        delete seatsStatus[code];
      }
    });

    await runAsync(
      `UPDATE productions SET rows_count = ?, cols_count = ?, seats_status_json = ? WHERE id = ?`,
      [cleanRows, cleanCols, JSON.stringify(seatsStatus), id]
    );

    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ???????.' });
  }
});

app.put('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const existing = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    if (!existing) {
      return res.status(404).json({ ok: false, message: '????? ??? ?????.' });
    }

    const { title, venue, date, price, description, image } = req.body || {};
    const nextTitle = (title ?? existing.title).toString().trim() || existing.title;
    const nextVenue = (venue ?? existing.venue).toString().trim() || existing.venue;
    const nextDate = (date ?? existing.date).toString().trim() || existing.date;
    const nextPrice = price !== undefined ? Math.max(0, Number(price) || 0) : existing.price;
    const nextDesc = description !== undefined ? String(description).trim() : existing.description;
    const nextImage = image !== undefined ? String(image).trim() : existing.image;

    await runAsync(
      `UPDATE productions SET title = ?, venue = ?, date = ?, price = ?, description = ?, image = ? WHERE id = ?`,
      [nextTitle, nextVenue, nextDate, nextPrice, nextDesc, nextImage, id]
    );

    const updated = await getAsync(`SELECT * FROM productions WHERE id = ?`, [id]);
    return res.json({ ok: true, production: mapProductionRow(updated) });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ?????.' });
  }
});

app.delete('/api/admin/productions/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM productions WHERE id = ?`, [id]);
    await runAsync(`DELETE FROM bookings WHERE production_id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ??? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/confirm-payment', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        seatsStatus[s] = 'paid';
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'paid' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.post('/api/admin/bookings/:id/cancel', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const bk = await getAsync(`SELECT * FROM bookings WHERE id = ?`, [id]);
    if (!bk) return res.status(404).json({ ok: false, message: '????? ??? ?????.' });

    const seats = JSON.parse(bk.seats_json || '[]');
    const prodRow = await getAsync(`SELECT * FROM productions WHERE id = ?`, [bk.production_id]);
    if (prodRow) {
      const seatsStatus = JSON.parse(prodRow.seats_status_json || '{}');
      seats.forEach((s) => {
        delete seatsStatus[s];
      });
      await runAsync(
        `UPDATE productions SET seats_status_json = ? WHERE id = ?`,
        [JSON.stringify(seatsStatus), prodRow.id]
      );
    }

    await runAsync(`UPDATE bookings SET status = 'cancelled' WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????.' });
  }
});

app.put('/api/admin/school-info', requireAdmin, async (req, res) => {
  try {
    const { name, tagline, aboutText } = req.body || {};
    await runAsync(
      `UPDATE school_settings SET name = ?, tagline = ?, about_text = ? WHERE id = 1`,
      [name, tagline, aboutText]
    );
    return res.json({ ok: true });
  } catch {
    return res.status(500).json({ ok: false, message: '???? ????? ?????? ???????.' });
  }
});
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

app.post('/api/upload', async (req, res) => {
  try {
    const authUser = parseToken(req);
    if (!authUser) {
      return res.status(401).json({ ok: false, message: '??? ????? ?????? ????? ???? ?????.' });
    }

    const { dataUrl, fileName } = req.body || {};
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ???? ????.' });
    }

    const match = /^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ ok: false, message: '???? ?????? ??? ??????.' });
    }

    let ext = match[1].toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (ext === 'svg+xml') ext = 'svg';
    const allowedExts = ['png', 'jpg', 'webp', 'gif', 'svg'];
    if (!allowedExts.includes(ext)) {
      return res.status(400).json({ ok: false, message: '?????? ?????? ??? ?????.' });
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 8 * 1024 * 1024) {
      return res.status(400).json({ ok: false, message: '??? ?????? ??? ?? ???? ??? ?? 8 ????????.' });
    }

    const safeBase = String(fileName || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 30);
    const uniqueName = `${safeBase || 'img'}-${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;
    const targetFile = path.join(uploadsDir, uniqueName);

    fs.writeFileSync(targetFile, buffer);
    const fileUrl = `/uploads/${uniqueName}`;
    return res.json({ ok: true, url: fileUrl });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ ok: false, message: '??? ??? ????? ??? ??????.' });
  }
});

initDatabase()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`SQLite API Server running on http://localhost:${PORT}`);
    });

app.get('/api/pages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM pages_content`);
    const pagesMap = {};
    for (const r of rows || []) {
      pagesMap[r.slug] = {
        slug: r.slug,
        title: r.title || '',
        subtitle: r.subtitle || '',
        body: r.body || ''
      };
    }
    return res.json({ ok: true, pages: pagesMap });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ????? ???????.' });
  }
});

app.put('/api/pages/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').trim();
    if (!slug) {
      return res.status(400).json({ ok: false, message: '??? ?????? ?????.' });
    }
    const { title = '', subtitle = '', body = '' } = req.body || {};
    await runAsync(
      `INSERT INTO pages_content (slug, title, subtitle, body)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         title = excluded.title,
         subtitle = excluded.subtitle,
         body = excluded.body`,
      [slug, String(title), String(subtitle), String(body)]
    );
    const updated = await getAsync(`SELECT * FROM pages_content WHERE slug = ?`, [slug]);
    return res.json({
      ok: true,
      page: updated || { slug, title: String(title), subtitle: String(subtitle), body: String(body) }
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || '???? ??? ????? ??????.' });
  }
});

app.post('/api/messages', async (req, res) => {
  try {
    const { name, email, subject, message } = req.body || {};
    if (!name || !email || !subject || !message) {
      return res.status(400).json({ error: '???? ?????? ??????.' });
    }
    const createdAt = new Date().toISOString();
    const info = await runAsync(
      `INSERT INTO contact_messages (name, email, subject, message, is_read, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
      [name.trim(), email.trim(), subject.trim(), message.trim(), createdAt]
    );
    const created = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [info.lastID]);
    return res.status(201).json(created || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???????.' });
  }
});

app.get('/api/messages', async (req, res) => {
  try {
    const rows = await allAsync(`SELECT * FROM contact_messages ORDER BY id DESC`);
    return res.json(rows || []);
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.patch('/api/messages/:id/read', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`UPDATE contact_messages SET is_read = 1 WHERE id = ?`, [id]);
    const updated = await getAsync(`SELECT * FROM contact_messages WHERE id = ?`, [id]);
    return res.json(updated || { ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ????? ???? ???????.' });
  }
});

app.delete('/api/messages/:id', async (req, res) => {
  try {
    const { id } = req.params;
    await runAsync(`DELETE FROM contact_messages WHERE id = ?`, [id]);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message || '???? ??? ???????.' });
  }
});

app.use((err, req, res, next) => {
  console.error('Unhandled Express error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ ok: false, message: '??? ??? ??? ????? ?? ??????.' });
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});
 -replace 'http://localhost:\$\{PORT\}/uploads/\$\{uniqueName\}', '/uploads/'
 = @"

const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
  res.sendFile(path.join(distDir, 'index.html'));
});