import { createApp } from './src/app.js';
import { config } from './src/config.js';

const app = createApp();
const host = '0.0.0.0';
const server = app.listen(config.port, host, () => {
  console.log(`Smart Traffic Simulator listening on http://${host}:${config.port}`);
  console.log('Health check: /api/health');
});

function shutdown() {
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
