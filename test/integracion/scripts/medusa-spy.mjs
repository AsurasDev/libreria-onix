import { createServer } from 'node:http';

const requests = [];
const port = Number(process.env.PORT ?? 9090);

const server = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/__requests') {
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ count: requests.length, requests }));
    return;
  }

  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString('utf8');
  requests.push({
    method: request.method,
    path: request.url,
    headers: request.headers,
    body
  });
  const payload = JSON.parse(body || '{}');
  const outcomes = (payload.events ?? []).map((event) => ({
    event_id: event.event_id,
    status: 'applied'
  }));
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ outcomes }));
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Espía de la frontera Medusa escuchando en :${port}`);
});
