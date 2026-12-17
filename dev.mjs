// Anonymous local preview only. Production credentials and mock identities
// never enter this preview. Authenticated cases run against a test database.
import './build.mjs';
import { createServer } from 'node:http';
const { default: site } = await import('../dist/server/index.js');
const args = process.argv.slice(2);
const port = Number(args.includes('--port') ? args[args.indexOf('--port') + 1] : process.env.PORT || 5173);
const host = args.includes('--host') ? args[args.indexOf('--host') + 1] : '127.0.0.1';
createServer(async (req, res) => {
  const request = new Request('http://localhost:' + port + req.url, { method: req.method });
  const reply = await site.fetch(request, {});
  res.writeHead(reply.status, Object.fromEntries(reply.headers));
  res.end(Buffer.from(await reply.arrayBuffer()));
}).listen(port, host, () => console.log('SHAPT preview http://localhost:' + port));
