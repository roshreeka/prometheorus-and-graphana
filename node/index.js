const express = require('express');
const client = require('prom-client');
const winston = require('winston');
const LokiTransport = require('winston-loki');

const app = express();
const PORT = process.env.PORT || 4000;
const LOKI_HOST = process.env.LOKI_HOST || 'http://loki:3100';

// Setup Winston Logger with Loki Transport
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console({
      format: winston.format.combine(
        winston.format.timestamp(),
        winston.format.colorize(),
        winston.format.simple()
      )
    }),
    new LokiTransport({
      host: LOKI_HOST,
      labels: { job: 'express-winston-logs', app: 'express-load-simulator' },
      json: true,
      replaceTimestamp: true,
      onConnectionError: (err) => console.error('Loki Transport Error:', err.message)
    })
  ]
});

// Enable default system metrics collection
const collectDefaultMetrics = client.collectDefaultMetrics;
collectDefaultMetrics({ register: client.register });

// --- Standard HTTP Metrics ---
const httpRequestCounter = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests received',
  labelNames: ['method', 'route', 'status_code']
});

const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 1.5, 2, 5]
});

const activeRequestsGauge = new client.Gauge({
  name: 'http_active_requests',
  help: 'Number of currently active HTTP requests'
});

const payloadSizeSummary = new client.Summary({
  name: 'request_payload_bytes',
  help: 'Request payload size in bytes',
  labelNames: ['route'],
  percentiles: [0.5, 0.9, 0.99]
});

// --- Custom Business & Infrastructure Metrics ---
const dbQueryDuration = new client.Histogram({
  name: 'db_query_duration_seconds',
  help: 'Duration of database queries in seconds',
  labelNames: ['query_type', 'table'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1]
});

const cacheRequestsCounter = new client.Counter({
  name: 'cache_requests_total',
  help: 'Total cache requests (hits and misses)',
  labelNames: ['cache_type', 'result']
});

const activeSessionsGauge = new client.Gauge({
  name: 'active_user_sessions',
  help: 'Current active logged-in user sessions',
  labelNames: ['tier']
});

const ordersProcessedCounter = new client.Counter({
  name: 'orders_processed_total',
  help: 'Total e-commerce orders processed',
  labelNames: ['payment_method', 'status']
});

// Baseline user sessions
activeSessionsGauge.set({ tier: 'standard' }, 120);
activeSessionsGauge.set({ tier: 'premium' }, 45);

// Middleware to track HTTP metrics and log to Winston/Loki
app.use((req, res, next) => {
  if (req.path === '/metrics') {
    return next();
  }

  activeRequestsGauge.inc();
  const end = httpRequestDuration.startTimer();
  const route = req.route ? req.route.path : req.path;

  const simulatedSize = Math.floor(Math.random() * 4096) + 128;
  payloadSizeSummary.observe({ route }, simulatedSize);

  res.on('finish', () => {
    activeRequestsGauge.dec();
    const statusCode = res.statusCode;
    const statusCodeStr = statusCode.toString();

    httpRequestCounter.inc({ method: req.method, route, status_code: statusCodeStr });
    end({ method: req.method, route, status_code: statusCodeStr });

    // Log request events to Winston -> Loki
    const logData = { method: req.method, route, statusCode, payloadSize: simulatedSize };

    if (statusCode >= 500) {
      logger.error(`HTTP Server Error ${statusCode} on ${req.method} ${route}`, logData);
    } else if (statusCode >= 400) {
      logger.warn(`HTTP Client Error ${statusCode} on ${req.method} ${route}`, logData);
    } else {
      logger.info(`HTTP ${req.method} ${route} ${statusCode}`, logData);
    }
  });

  next();
});

// Expose Prometheus metrics endpoint
app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', client.register.contentType);
    res.end(await client.register.metrics());
  } catch (ex) {
    res.status(500).end(ex);
  }
});

// --- Base Routes ---
app.get('/', (req, res) => {
  res.json({ message: 'System Load Simulator API running', metrics: '/metrics' });
});

app.get('/api/fast', (req, res) => {
  const delay = Math.floor(Math.random() * 30) + 5;
  setTimeout(() => {
    res.json({ status: 'success', latency: `${delay}ms` });
  }, delay);
});

app.get('/api/slow', (req, res) => {
  const delay = Math.floor(Math.random() * 1000) + 200;
  setTimeout(() => {
    logger.warn(`Slow response warning: ${delay}ms on /api/slow`, { delayMs: delay });
    res.json({ status: 'success', latency: `${delay}ms` });
  }, delay);
});

app.get('/api/error', (req, res) => {
  const statusCodes = [400, 403, 404, 500, 503];
  const selectedCode = statusCodes[Math.floor(Math.random() * statusCodes.length)];

  if (selectedCode >= 500) {
    logger.error(`Critical backend exception generated on /api/error code=${selectedCode}`, { errorCode: selectedCode });
  } else {
    logger.warn(`Client authorization/not found error on /api/error code=${selectedCode}`, { errorCode: selectedCode });
  }

  res.status(selectedCode).json({ status: 'error', code: selectedCode });
});

app.get('/api/heavy', (req, res) => {
  const start = Date.now();
  let val = 0;
  for (let i = 0; i < 4e6; i++) {
    val += Math.sqrt(i) * Math.sin(i);
  }
  const duration = Date.now() - start;
  logger.info(`CPU heavy calculation finished in ${duration}ms`, { durationMs: duration });
  res.json({ status: 'success', duration: `${duration}ms`, result: val });
});

// --- Custom Metric & Logging Endpoints ---
app.get('/api/db-query', (req, res) => {
  const types = ['SELECT', 'INSERT', 'UPDATE', 'DELETE'];
  const tables = ['users', 'orders', 'products', 'inventory'];
  const queryType = types[Math.floor(Math.random() * types.length)];
  const table = tables[Math.floor(Math.random() * tables.length)];

  const queryTimeSec = (Math.random() * 0.15) + 0.005;
  dbQueryDuration.observe({ query_type: queryType, table }, queryTimeSec);

  logger.info(`Database ${queryType} executed on ${table}`, { queryType, table, queryTimeMs: (queryTimeSec * 1000).toFixed(2) });
  res.json({ status: 'success', query_type: queryType, table, execution_time: `${(queryTimeSec * 1000).toFixed(2)}ms` });
});

app.get('/api/cache', (req, res) => {
  const isHit = Math.random() > 0.3;
  const result = isHit ? 'hit' : 'miss';
  cacheRequestsCounter.inc({ cache_type: 'redis', result });

  if (!isHit) {
    logger.warn(`Redis Cache Miss for session key`, { cacheKey: 'session:user:token', cache_type: 'redis' });
  } else {
    logger.info(`Redis Cache Hit`, { cache_type: 'redis' });
  }

  res.json({ status: 'success', cache: 'redis', result });
});

app.get('/api/checkout', (req, res) => {
  const methods = ['credit_card', 'paypal', 'crypto'];
  const method = methods[Math.floor(Math.random() * methods.length)];
  const isSuccess = Math.random() > 0.15;
  const status = isSuccess ? 'success' : 'failed';

  ordersProcessedCounter.inc({ payment_method: method, status });
  dbQueryDuration.observe({ query_type: 'INSERT', table: 'orders' }, (Math.random() * 0.08) + 0.01);
  cacheRequestsCounter.inc({ cache_type: 'redis', result: 'hit' });

  if (isSuccess) {
    logger.info(`Order placed successfully via ${method}`, { payment_method: method, orderId: `ORD-${Date.now()}` });
  } else {
    logger.error(`Order payment processing failed via ${method}`, { payment_method: method, errorReason: 'Declined' });
  }

  res.status(isSuccess ? 200 : 400).json({ status, payment_method: method });
});

app.get('/api/login', (req, res) => {
  const tier = Math.random() > 0.3 ? 'standard' : 'premium';
  const delta = Math.random() > 0.4 ? 1 : -1;
  activeSessionsGauge.inc({ tier }, delta);

  logger.info(`User session ${delta > 0 ? 'created' : 'terminated'} for ${tier} tier`, { tier, delta });
  res.json({ status: 'success', action: 'session_update', tier, delta });
});

// Start Server
app.listen(PORT, () => {
  logger.info(`Express Server listening on port ${PORT}`);
  logger.info(`Winston Loki transport pushing logs to ${LOKI_HOST}`);
  console.log(`Server listening on port ${PORT}`);
  console.log(`Prometheus metrics available at http://localhost:${PORT}/metrics`);
});

// --- Background Traffic Generator ---
const endpoints = [
  '/api/fast', '/api/fast', '/api/fast',
  '/api/db-query', '/api/db-query',
  '/api/cache', '/api/cache',
  '/api/checkout',
  '/api/login',
  '/api/slow',
  '/api/heavy',
  '/api/error'
];

const simulateTraffic = () => {
  const burstCount = Math.floor(Math.random() * 3) + 1;
  for (let i = 0; i < burstCount; i++) {
    const chosenEndpoint = endpoints[Math.floor(Math.random() * endpoints.length)];
    httpGet(`http://127.0.0.1:${PORT}${chosenEndpoint}`);
  }

  const nextInterval = Math.floor(Math.random() * 300) + 100;
  setTimeout(simulateTraffic, nextInterval);
};

const httpGet = (url) => {
  const http = require('http');
  http.get(url, (res) => {
    res.on('data', () => { });
  }).on('error', () => { });
};

setTimeout(simulateTraffic, 1000);
