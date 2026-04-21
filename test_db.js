
require('dotenv').config();
const { Client } = require('pg');
const dns = require('dns').promises;

async function testConnection() {
  const urlStr = process.env.DATABASE_URL;
  const url = new URL(urlStr);
  const hostname = url.hostname;
  
  console.log('[DNS] Overriding DNS servers to Google (8.8.8.8)...');
  require('dns').setServers(['8.8.8.8']);

  try {
    console.log(`[DNS] Resolving ${hostname}...`);
    const addresses = await dns.resolve4(hostname);
    const ip = addresses[0];
    console.log(`[DNS] Resolved to ${ip}`);

    // Reconstruct connection string replacing hostname with IP
    const newUrlStr = urlStr.replace(hostname, ip);
    console.log(`[DB] Using URL: ${newUrlStr.replace(url.password, '****')}`);

    const client = new Client({
      connectionString: newUrlStr,
      ssl: {
          rejectUnauthorized: false,
          servername: hostname // MUST set this for SNI
      }
    });

    console.log('[DB] Connecting...');
    await client.connect();
    console.log('[DB] Successfully connected!');
    const res = await client.query('SELECT NOW()');
    console.log('[DB] Server time:', res.rows[0].now);
    await client.end();
  } catch (err) {
    console.error('[FATAL] Connection failed:', err.message);
  }
}

testConnection();
