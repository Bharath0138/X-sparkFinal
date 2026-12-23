export function getHealth(_req, res) {
  res.json({
    status: 'ok',
    service: 'smart-traffic-simulator-api',
    timestamp: new Date().toISOString(),
  });
}
