/*
 * ============================================================
 *  HARVESTGUARD AI — Backend Server
 *  Stack: Node.js + Express + PostgreSQL + WebSocket + Grok AI
 * ============================================================
 *
 *  SETUP COMMANDS:
 *  mkdir harvestguard-backend && cd harvestguard-backend
 *  npm init -y
 *  npm install express pg ws dotenv node-fetch cors
 *
 *  Create .env file (see bottom of this file for template)
 *  node server.js
 * ============================================================
 */

require('dotenv').config();
const express   = require('express');
const { Pool }  = require('pg');
const WebSocket = require('ws');
const cors      = require('cors');
const fetch     = require('node-fetch');
const dns       = require('dns').promises;

const app  = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());


// ─── PostgreSQL Connection ─────────────────────────────────
async function getDbConfig() {
  const urlStr = process.env.DATABASE_URL;
  if (!urlStr) throw new Error('DATABASE_URL is missing in .env');

  const url = new URL(urlStr);
  const hostname = url.hostname;

  // Handle localhost connection
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    console.log(`[DB] Using local PostgreSQL on ${hostname}...`);
    return {
      host: hostname,
      port: url.port || 5432,
      user: url.username,
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
      ssl: false, // Usually local doesn't use SSL
      keepAlive: true,
      connectionTimeoutMillis: 10000
    };
  }

  // Handle Mock mode
  if (urlStr === 'mock') {
    return 'mock';
  }

  // Use Google DNS to bypass local ISP blocks (like JioFiber)
  try {
    console.log(`[DNS] Resolving ${hostname} using Google DNS...`);
    dns.setServers(['8.8.8.8', '1.1.1.1']);
    const addresses = await dns.resolve4(hostname);
    const ip = addresses[0];
    console.log(`[DNS] Resolved to ${ip} ✓`);

    return {
      host: ip,
      port: url.port || 5432,
      user: url.username,
      password: decodeURIComponent(url.password),
      database: url.pathname.slice(1),
      ssl: { 
        rejectUnauthorized: false,
        servername: hostname // CRITICAL for Neon/SNI
      },
      keepAlive: true,
      connectionTimeoutMillis: 30000 // 30s
    };
  } catch (err) {
    console.warn(`[DNS] Manual resolution failed: ${err.message}. Falling back to default.`);
    return {
      connectionString: urlStr,
      ssl: { rejectUnauthorized: false },
      keepAlive: true,
      connectionTimeoutMillis: 30000
    };
  }
}

let db;

// ─── Alert Thresholds ─────────────────────────────────────
const THRESHOLDS = {
  temp_critical:   parseFloat(process.env.TEMP_CRITICAL   || '12'),
  temp_warning:    parseFloat(process.env.TEMP_WARNING    || '8'),
  humidity_low:    parseFloat(process.env.HUMIDITY_LOW    || '50'),
  freshness_alert: parseInt(process.env.FRESHNESS_ALERT   || '60'),
  // How many consecutive bad readings before triggering AI
  consecutive_bad: parseInt(process.env.CONSECUTIVE_BAD   || '3'),
};

// In-memory state per truck
const truckState = {};

// ─── Initialize Database ───────────────────────────────────
async function initDB() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS sensor_readings (
      id            SERIAL PRIMARY KEY,
      truck_id      VARCHAR(50) NOT NULL,
      farmer_id     VARCHAR(50),
      temperature   NUMERIC(5,2),
      humidity      NUMERIC(5,2),
      mq135_raw     INTEGER,
      mq135_ppm     INTEGER,
      freshness     INTEGER,
      mq135_alert   BOOLEAN DEFAULT FALSE,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id            SERIAL PRIMARY KEY,
      truck_id      VARCHAR(50) NOT NULL,
      farmer_id     VARCHAR(50),
      alert_type    VARCHAR(50),
      temp_at_alert NUMERIC(5,2),
      freshness_at_alert INTEGER,
      ai_triggered  BOOLEAN DEFAULT FALSE,
      resolved      BOOLEAN DEFAULT FALSE,
      created_at    TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS deals (
      id            SERIAL PRIMARY KEY,
      truck_id      VARCHAR(50),
      farmer_id     VARCHAR(50),
      buyer_name    VARCHAR(200),
      buyer_type    VARCHAR(50),
      spinach_price NUMERIC(8,2),
      broccoli_price NUMERIC(8,2),
      total_value   NUMERIC(10,2),
      status        VARCHAR(30) DEFAULT 'pending',
      alert_id      INTEGER REFERENCES alerts(id),
      created_at    TIMESTAMPTZ DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_sensor_truck ON sensor_readings(truck_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_alerts_truck ON alerts(truck_id, resolved);
  `);
  console.log('[DB] Tables ready ✓');
}

// ─── WebSocket Server ──────────────────────────────────────
const wss = new WebSocket.Server({ noServer: true });
const connectedClients = new Map(); // truckId → Set of WebSocket clients

wss.on('connection', (ws, req) => {
  // URL: /ws/truck-042 or /ws/farmer-dashboard
  const url      = req.url || '';
  const truckId  = url.split('/').pop() || 'unknown';

  if (!connectedClients.has(truckId)) {
    connectedClients.set(truckId, new Set());
  }
  connectedClients.get(truckId).add(ws);
  console.log(`[WS] Client connected for: ${truckId} (total: ${connectedClients.get(truckId).size})`);

  ws.on('close', () => {
    connectedClients.get(truckId)?.delete(ws);
    console.log(`[WS] Client disconnected from: ${truckId}`);
  });

  ws.on('error', (err) => {
    console.error(`[WS] Error on ${truckId}:`, err.message);
  });

  // Send current truck state on connect
  if (truckState[truckId]) {
    ws.send(JSON.stringify({ type: 'state_sync', data: truckState[truckId] }));
  }
});

// Broadcast to all clients watching a truck
function broadcast(truckId, message) {
  const clients = connectedClients.get(truckId);
  if (!clients) return;
  const payload = JSON.stringify(message);
  clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  });
}

// ─── Sensor Ingestion Endpoint ────────────────────────────
// Called by ESP32 every 10 seconds
app.post('/api/sensors', async (req, res) => {
  // Simple device auth
  const deviceSecret = req.headers['x-device-secret'];
  if (deviceSecret !== process.env.DEVICE_SECRET) {
    return res.status(401).json({ error: 'Unauthorized device' });
  }

  const {
    truck_id, farmer_id,
    temperature, humidity,
    mq135_raw = 0, mq135_ppm = 0,
    mq135_alert = false, freshness
  } = req.body;

  if (!truck_id || temperature == null || humidity == null || freshness == null) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  try {
    // 1. Save to database
    await db.query(`
      INSERT INTO sensor_readings
        (truck_id, farmer_id, temperature, humidity, mq135_raw, mq135_ppm, freshness, mq135_alert)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    `, [truck_id, farmer_id, temperature, humidity, mq135_raw, mq135_ppm, freshness, mq135_alert]);

    // 2. Update in-memory state
    if (!truckState[truck_id]) {
      truckState[truck_id] = { badReadingCount: 0, alertActive: false };
    }
    const state = truckState[truck_id];
    state.lastReading = { temperature, humidity, mq135_raw, mq135_ppm, freshness, mq135_alert };
    state.updatedAt = new Date().toISOString();

    // 3. Broadcast live data to WebSocket clients
    broadcast(truck_id, {
      type: 'sensor_update',
      data: { truck_id, temperature, humidity, freshness, mq135_raw, mq135_ppm }
    });

    // 4. Check thresholds
    const isBad = (
      temperature > THRESHOLDS.temp_warning ||
      humidity    < THRESHOLDS.humidity_low ||
      freshness   < THRESHOLDS.freshness_alert ||
      mq135_alert === true
    );

    let alertTriggered = false;

    if (isBad) {
      state.badReadingCount++;
      console.log(`[THRESHOLD] ${truck_id} — bad reading #${state.badReadingCount}: temp=${temperature} fresh=${freshness}`);

      if (state.badReadingCount >= THRESHOLDS.consecutive_bad && !state.alertActive) {
        state.alertActive = true;
        state.badReadingCount = 0;
        alertTriggered = true;

        // 5. Save alert to DB
        const alertResult = await db.query(`
          INSERT INTO alerts (truck_id, farmer_id, alert_type, temp_at_alert, freshness_at_alert, ai_triggered)
          VALUES ($1, $2, $3, $4, $5, TRUE)
          RETURNING id
        `, [
          truck_id, farmer_id,
          temperature > THRESHOLDS.temp_critical ? 'CRITICAL_TEMP' : 'QUALITY_DEGRADATION',
          temperature, freshness
        ]);

        const alertId = alertResult.rows[0].id;
        console.log(`[ALERT] ⚠ Alert #${alertId} created for ${truck_id}`);

        // 6. Broadcast alert to frontend
        broadcast(truck_id, {
          type:         'alert',
          alert_id:     alertId,
          reason:       `Temperature ${temperature}°C / Freshness ${freshness}/100`,
          temperature,
          freshness,
          humidity
        });

        // 7. Trigger Grok AI negotiation (async, don't block response)
        triggerAINegotiation(truck_id, farmer_id, alertId, { temperature, humidity, freshness });
      }
    } else {
      // Reset bad reading count if sensor recovers
      state.badReadingCount = Math.max(0, state.badReadingCount - 1);
    }

    return res.json({
      status:          'ok',
      freshness,
      alert_triggered: alertTriggered,
      bad_count:       state.badReadingCount
    });

  } catch (err) {
    console.error('[DB] Insert error:', err.message);
    return res.status(500).json({ error: 'Database error' });
  }
});

// ─── Grok AI Negotiation ──────────────────────────────────
async function triggerAINegotiation(truckId, farmerId, alertId, sensors) {
  console.log(`[GROK] Starting AI negotiation for ${truckId}...`);

  broadcast(truckId, {
    type:    'negotiation_started',
    alert_id: alertId,
    message: 'AI negotiation agent activated...'
  });

  const systemPrompt = `You are HarvestGuard AI, an automated agricultural negotiation agent.
A cargo truck has detected spoilage risk. Your job is to find the best buyer for the affected produce.
Cargo: 180kg Spinach, 120kg Broccoli.
Current sensor readings:
- Temperature: ${sensors.temperature}°C (danger threshold: 8°C)
- Humidity: ${sensors.humidity}%
- Freshness Index: ${sensors.freshness}/100
- Location: Punjab/Haryana region, India

Find 3-4 realistic nearby buyers and negotiate realistic prices considering the freshness degradation.
Respond ONLY with JSON in this exact format:
{
  "area": "Name of nearby town/area",
  "summary": "Brief analysis of situation",
  "buyers": [
    {
      "id": "b1",
      "name": "Buyer Name",
      "type": "WHOLESALE|RETAIL|FPO",
      "distance": "2.3 km",
      "contact": "Contact Person Name",
      "outcome": "offer|reject",
      "rejectReason": "Reason if rejected",
      "prices": { "spinach": 25, "broccoli": 38, "total": 9060 },
      "negotiation": [
        { "role": "ai", "text": "Opening message from HarvestGuard AI" },
        { "role": "buyer", "text": "Buyer response" },
        { "role": "ai", "text": "Counter-offer or acceptance" },
        { "role": "buyer", "text": "Final response" }
      ]
    }
  ],
  "fallback_vendors": [
    {
      "id": "fb1",
      "name": "Pre-agreed Fallback Vendor",
      "type": "WHOLESALE",
      "fixed_price_spinach": 20,
      "fixed_price_broccoli": 30,
      "contact": "Phone: +91-XXXXX",
      "note": "Always accepts, guaranteed buyer"
    }
  ]
}`;

  try {
    const response = await fetch('https://api.x.ai/v1/chat/completions', {
      method:  'POST',
      headers: {
        'Content-Type':  'application/json',
        'Authorization': `Bearer ${process.env.GROK_API_KEY}`
      },
      body: JSON.stringify({
        model:       'grok-3-mini',
        max_tokens:  2000,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: `Analyze and negotiate. Truck: ${truckId}, Alert ID: ${alertId}` }
        ]
      })
    });

    if (!response.ok) {
      throw new Error(`Grok API error: ${response.status} ${await response.text()}`);
    }

    const grokData = await response.json();
    const rawText  = grokData.choices?.[0]?.message?.content || '{}';

    // Strip markdown code fences if present
    const cleaned  = rawText.replace(/```json\n?|```\n?/g, '').trim();
    const result   = JSON.parse(cleaned);

    console.log(`[GROK] ✓ Got ${result.buyers?.length || 0} buyers for ${truckId}`);

    // Broadcast full negotiation result to frontend
    broadcast(truckId, {
      type:              'negotiation_result',
      alert_id:          alertId,
      area:              result.area,
      summary:           result.summary,
      buyers:            result.buyers            || [],
      fallback_vendors:  result.fallback_vendors  || []
    });

    // Save fallback vendors and initial offers to DB for record
    if (result.buyers) {
      for (const buyer of result.buyers) {
        if (buyer.outcome === 'offer' && buyer.prices) {
          await db.query(`
            INSERT INTO deals (truck_id, farmer_id, buyer_name, buyer_type, spinach_price, broccoli_price, total_value, status, alert_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,'pending',$8)
          `, [truckId, farmerId, buyer.name, buyer.type, buyer.prices.spinach, buyer.prices.broccoli, buyer.prices.total, alertId]);
        }
      }
    }

  } catch (err) {
    console.error('[GROK] Error:', err.message);

    // Broadcast fallback vendors if AI fails
    broadcast(truckId, {
      type:    'negotiation_result',
      alert_id: alertId,
      area:    'Nearby Area',
      summary: 'AI negotiation failed — showing pre-agreed fallback vendors.',
      buyers:  [],
      fallback_vendors: [
        { id: 'fb1', name: 'Punjab Agri Co-op', type: 'WHOLESALE', fixed_price_spinach: 20, fixed_price_broccoli: 30, contact: '+91-98765-00001', note: 'Guaranteed buyer, always available' },
        { id: 'fb2', name: 'Kisan Mandi Ludhiana', type: 'WHOLESALE', fixed_price_spinach: 18, fixed_price_broccoli: 28, contact: '+91-98765-00002', note: 'High volume, no quality checks' }
      ]
    });
  }
}

// ─── Deal Confirmation Endpoint ───────────────────────────
// Called when farmer accepts a deal on the website
app.post('/api/deals/confirm', async (req, res) => {
  const { truck_id, farmer_id, buyer_name, buyer_type, spinach_price, broccoli_price, total_value, alert_id } = req.body;

  try {
    // Mark all other pending deals for this alert as rejected
    await db.query(`UPDATE deals SET status='rejected' WHERE alert_id=$1 AND status='pending'`, [alert_id]);

    // Save confirmed deal
    const result = await db.query(`
      INSERT INTO deals (truck_id, farmer_id, buyer_name, buyer_type, spinach_price, broccoli_price, total_value, status, alert_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,'confirmed',$8)
      RETURNING id
    `, [truck_id, farmer_id, buyer_name, buyer_type, spinach_price, broccoli_price, total_value, alert_id]);

    // Mark alert as resolved
    await db.query(`UPDATE alerts SET resolved=TRUE WHERE id=$1`, [alert_id]);

    // Update in-memory state
    if (truckState[truck_id]) {
      truckState[truck_id].alertActive = false;
    }

    // Broadcast deal confirmed
    broadcast(truck_id, { type: 'deal_confirmed', deal_id: result.rows[0].id, buyer_name, total_value });

    console.log(`[DEAL] ✓ Deal confirmed for ${truck_id} with ${buyer_name} — ₹${total_value}`);
    return res.json({ success: true, deal_id: result.rows[0].id });
  } catch (err) {
    console.error('[DEAL] Error:', err.message);
    return res.status(500).json({ error: 'Failed to confirm deal' });
  }
});

// ─── REST API Endpoints ────────────────────────────────────

// Latest reading for a truck
app.get('/api/sensors/:truckId/latest', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT * FROM sensor_readings WHERE truck_id=$1 ORDER BY created_at DESC LIMIT 1
    `, [req.params.truckId]);
    res.json(result.rows[0] || null);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Last N readings (for chart history)
app.get('/api/sensors/:truckId/history', async (req, res) => {
  const limit = parseInt(req.query.limit) || 50;
  try {
    const result = await db.query(`
      SELECT temperature, humidity, freshness, mq135_ppm, created_at
      FROM sensor_readings WHERE truck_id=$1
      ORDER BY created_at DESC LIMIT $2
    `, [req.params.truckId, limit]);
    res.json(result.rows.reverse()); // oldest first
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Active alerts
app.get('/api/alerts/:truckId', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT * FROM alerts WHERE truck_id=$1 AND resolved=FALSE ORDER BY created_at DESC
    `, [req.params.truckId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// All confirmed deals for a farmer
app.get('/api/deals/:farmerId', async (req, res) => {
  try {
    const result = await db.query(`
      SELECT * FROM deals WHERE farmer_id=$1 AND status='confirmed' ORDER BY created_at DESC
    `, [req.params.farmerId]);
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), timestamp: new Date().toISOString() });
});

// ─── HTTP + WebSocket Server ───────────────────────────────
const server = require('http').createServer(app);

// Upgrade HTTP → WebSocket for /ws/* paths
server.on('upgrade', (req, socket, head) => {
  if (req.url.startsWith('/ws/')) {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

// ─── Mock DB Helper ────────────────────────────────────────
function createMockDb() {
  console.log('[MOCK] Initializing Mock Database Mode...');
  return {
    query: async (text, params) => {
      if (text.includes('RETURNING id')) {
        return { rows: [{ id: Math.floor(Math.random() * 1000) }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => {
      return {
        query: async (text, params) => ({ rows: [], rowCount: 0 }),
        release: () => {}
      };
    },
    on: () => {}
  };
}

// ─── Start ─────────────────────────────────────────────────
async function start() {
  try {
    console.log('[DB] Configuring connection...');
    const config = await getDbConfig();
    
    if (config === 'mock') {
        db = createMockDb();
    } else {
        db = new Pool(config);
        db.on('error', (err) => {
          console.error('[DB] Unexpected error:', err.message);
        });

        console.log('[DB] Connecting to database...');
        try {
            const client = await db.connect();
            console.log('[DB] Connected to PostgreSQL ✓');
            client.release();
        } catch (dbErr) {
            console.warn(`[DB] Real database connection failed: ${dbErr.message}`);
            console.warn('[DB] Falling back to MOCK mode for local demo!');
            db = createMockDb();
        }
    }

    await initDB();
    server.listen(PORT, () => {
      console.log(`\n========================================`);
      console.log(`  HARVESTGUARD Backend running!`);
      console.log(`  HTTP: http://localhost:${PORT}`);
      console.log(`  WS:   ws://localhost:${PORT}/ws/{truck-id}`);
      console.log(`========================================\n`);
    });
  } catch (err) {
    console.error('[FATAL] Startup error:', err.message);
    console.error('[FATAL] Full error:', err);
    process.exit(1);
  }
}

start();
