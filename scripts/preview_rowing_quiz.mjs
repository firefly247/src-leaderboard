import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, resolve, sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {actors, quizDatabase} from '../tests/fixtures/rowing-quiz-db.mjs';

const staticRoot = resolve('static');
const quizPath = '/static/rowing-quiz/';
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.png': 'image/png',
};
const inject = `<script>
  window.ROWING_QUIZ_PREVIEW = {
    async rpc(action, params) {
      const res = await fetch('/__rowing_quiz_rpc', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action, params}),
      });
      return res.json();
    },
  };
</script>`;

export async function startPreview({pglite, questionFile, port = 0} = {}) {
  const questions = questionFile
    ? JSON.parse((await readFile(questionFile, 'utf8')).replace(/^\uFEFF/, ''))
    : undefined;
  const {db, rpc} = await quizDatabase(pglite, questions);
  await db.exec("update rowing_quiz.event set admin_only = false, opens_at = now() - interval '1 hour', closes_at = now() + interval '1 day'");
  const server = createServer(async (req, res) => {
    try {
      const {pathname} = new URL(req.url, 'http://127.0.0.1');
      res.setHeader('Cache-Control', 'no-store');
      if (pathname === '/__rowing_quiz_rpc' && req.method === 'POST') {
        res.setHeader('Content-Type', 'application/json');
        req.setEncoding('utf8');
        let body = '';
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1024) throw new Error('Request too large');
        }
        const {action, params} = JSON.parse(body);
        try {
          res.end(JSON.stringify({data: await rpc(actors.admin, action, params)}));
        } catch (error) {
          res.end(JSON.stringify({error: {message: error.message}}));
        }
        return;
      }
      const relative = pathname === quizPath ? 'rowing-quiz/index.html' : pathname.slice('/static/'.length);
      const file = resolve(staticRoot, relative);
      const type = types[extname(file)];
      if (!pathname.startsWith('/static/') || !file.startsWith(staticRoot + sep) || !type || req.method !== 'GET') {
        res.writeHead(404).end();
        return;
      }
      const content = await readFile(file);
      res.setHeader('Content-Type', type);
      res.end(file === resolve(staticRoot, 'rowing-quiz/index.html')
        ? content.toString('utf8').replace('</head>', inject + '</head>')
        : content);
    } catch {
      res.writeHead(404).end();
    }
  });
  try {
    await new Promise((ready, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', ready);
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  return {
    db,
    url: `http://127.0.0.1:${server.address().port}${quizPath}`,
    async close() {
      await new Promise(done => server.close(done));
      await db.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [pglite, questionFile] = process.argv.slice(2);
  if (!pglite) throw new Error('Usage: node scripts/preview_rowing_quiz.mjs <PGlite dist/index.js> [questions.json]');
  const preview = await startPreview({pglite, questionFile, port: 8046});
  console.log(preview.url);
  process.once('SIGINT', () => preview.close());
}
