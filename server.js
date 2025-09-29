require('dotenv').config();
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const mysql = require('mysql2/promise');
const cors = require('cors');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

const app = express();

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.IO with CORS configuration
const io = new Server(server, {
  cors: {
    origin: process.env.NODE_ENV === 'production' 
      ? process.env.FRONTEND_URL || 'http://localhost:3000'
      : '*',
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Database Initialization Helpers ---
const DB_NAME = process.env.DB_NAME || 'group_chat_app';
const dbBaseConfig = {
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  port: process.env.DB_PORT ? Number(process.env.DB_PORT) : 3306,
  // Optional SSL for managed providers (Railway/PlanetScale). Set DB_SSL=true in .env
  ...(process.env.DB_SSL === 'true' && {
    ssl: { rejectUnauthorized: false },
  }),
  // no database here yet; we add it after ensuring it exists
};

let pool; // will be assigned after ensuring database

async function ensureDatabaseExists() {
  let connection;
  try {
    connection = await mysql.createConnection(dbBaseConfig);
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    console.log(`[DB] Database '${DB_NAME}' is ready.`);
  } catch (err) {
    throw enrichDbError(err, 'While ensuring database existence');
  } finally {
    if (connection) await connection.end();
  }
}

function createPool() {
  pool = mysql.createPool({
    ...dbBaseConfig,
    database: DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });
  return pool;
}

function enrichDbError(err, phase) {
  if (!err || typeof err !== 'object') return err;
  if (err.code === 'ECONNREFUSED') {
    err.hint = `Cannot connect to MySQL at ${dbBaseConfig.host}:${dbBaseConfig.port}.\n` +
      '- Is the MySQL service running? (Windows Services > MySQL)\n' +
      '- Can you connect manually: mysql -u ' + dbBaseConfig.user + ' -p\n' +
      '- Is the port correct? If using XAMPP it might be 3306 or 3307. Set DB_PORT in .env if different.\n' +
      '- Is there a firewall or antivirus blocking the port?';
  }
  return err;
}

async function withRetry(fn, { attempts = 5, delayMs = 1000, factor = 1.5, label = 'operation' } = {}) {
  let lastError;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const enriched = enrichDbError(err, label);
      console.warn(`[Retry] ${label} attempt ${i}/${attempts} failed: ${enriched.code || enriched.message}`);
      if (enriched.hint) console.warn(enriched.hint);
      if (i < attempts) {
        const wait = Math.round(delayMs * Math.pow(factor, i - 1));
        await new Promise(r => setTimeout(r, wait));
      }
    }
  }
  throw lastError;
}

/**
 * Initialize database tables if they don't exist
 */
async function initializeDatabase() {
  try {
    // Create users table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(50) NOT NULL UNIQUE,
        password VARCHAR(255) NOT NULL,
        profile_image VARCHAR(255),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // Create messages table
    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NOT NULL,
        message_text TEXT NOT NULL,
        is_anonymous BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

    console.log('[DB] Tables initialized successfully');
  } catch (error) {
    console.error('[DB] Error initializing database schema:', error);
    if (error.hint) console.error(error.hint);
    throw error;
  }
}

// Socket.IO connection
io.on('connection', (socket) => {
  console.log('New client connected');

  // Join room
  socket.on('join', async (userId) => {
    socket.join('group_chat');
    console.log(`User ${userId} joined the group chat`);
    
    // Send updated user count to all clients
    const [rows] = await pool.query('SELECT COUNT(DISTINCT user_id) as count FROM messages');
    io.emit('userCount', rows[0].count || 0);
  });

  // Handle new message
  socket.on('sendMessage', async (data) => {
    try {
      const [result] = await pool.query(
        'INSERT INTO messages (user_id, message_text, is_anonymous) VALUES (?, ?, ?)',
        [data.userId, data.message, data.isAnonymous]
      );

      const [messageData] = await pool.query(
        `SELECT m.*, u.username, u.profile_image 
         FROM messages m 
         JOIN users u ON m.user_id = u.id 
         WHERE m.id = ?`,
        [result.insertId]
      );

      io.to('group_chat').emit('newMessage', {
        ...messageData[0],
        // If message is anonymous, override username and remove profile image
        ...(data.isAnonymous && {
          username: 'Anonymous',
          profile_image: null,
        }),
      });
    } catch (error) {
      console.error('Error sending message:', error);
    }
  });

  socket.on('disconnect', () => {
    console.log('Client disconnected');
  });
});

// Middleware to verify JWT token
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.sendStatus(401);

  jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key', (err, user) => {
    if (err) return res.sendStatus(403);
    req.user = user;
    next();
  });
};

// API Routes
app.post('/api/register', async (req, res) => {
  try {
    const { username, password, profileImage } = req.body;
    
    // Input validation
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }

    // Check if user already exists
    const [existingUsers] = await pool.query('SELECT id FROM users WHERE username = ?', [username]);
    if (existingUsers.length > 0) {
      return res.status(400).json({ error: 'Username already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);
    
    // Create user
    const [result] = await pool.query(
      'INSERT INTO users (username, password, profile_image) VALUES (?, ?, ?)',
      [username, hashedPassword, profileImage]
    );
    
    // Generate JWT token
    const token = jwt.sign(
      { id: result.insertId, username },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.status(201).json({ 
      token,
      user: {
        id: result.insertId,
        username,
        profile_image: profileImage,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    // Input validation
    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password are required' });
    }
    
    // Find user
    const [users] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
    
    if (users.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    const user = users[0];
    
    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    
    // Generate JWT token
    const token = jwt.sign(
      { id: user.id, username: user.username },
      process.env.JWT_SECRET || 'your-secret-key',
      { expiresIn: '24h' }
    );
    
    res.json({ 
      token,
      user: {
        id: user.id,
        username: user.username,
        profile_image: user.profile_image,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.get('/api/validate-token', authenticateToken, (req, res) => {
  res.json({ valid: true, user: req.user });
});

app.get('/api/messages', async (req, res) => {
  try {
    const [messages] = await pool.query(
      `SELECT m.*, u.username, u.profile_image 
       FROM messages m 
       JOIN users u ON m.user_id = u.id 
       ORDER BY m.created_at DESC 
       LIMIT 50`
    );
    
    // Process messages to handle anonymous status
    const processedMessages = messages.map(msg => ({
      ...msg,
      ...(msg.is_anonymous && {
        username: 'Anonymous',
        profile_image: null,
      }),
    }));
    
    res.json(processedMessages.reverse()); // Return in chronological order
  } catch (error) {
    console.error('Error fetching messages:', error);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// Serve static files in production
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'public')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });
}

const PORT = process.env.PORT || 3000;

// Full startup sequence with clearer diagnostics
(async () => {
  console.log('[Startup] Beginning server initialization...');
  console.log(`[Startup] Target DB: ${DB_NAME} @ ${dbBaseConfig.host}:${dbBaseConfig.port} (user: ${dbBaseConfig.user})`);
  try {
    await withRetry(() => ensureDatabaseExists(), { label: 'ensureDatabase', attempts: 3, delayMs: 800 });
    createPool();
    await withRetry(() => initializeDatabase(), { label: 'initializeSchema', attempts: 2, delayMs: 1000 });
    server.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (err) {
    const enriched = enrichDbError(err, 'startup');
    console.error('[Startup] Failed to start server due to database error:', enriched);
    if (enriched.hint) console.error(enriched.hint);
    console.error('Exiting. Fix the database issue and restart.');
    process.exit(1);
  }
})();
