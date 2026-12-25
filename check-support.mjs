import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const out = mkdtempSync(join(tmpdir(),'botarena-package-'));
try {
  const result = spawnSync(process.execPath,['main.ts'],{env:{...process.env,MAKEFUN_OUTPUT_DIR:out},encoding:'utf8'});
  assert(existsSync(join(out,'game/index.html')),result.stderr);
  assert.equal(readFileSync(join(out,'game/src/main.js'),'utf8'),readFileSync('game/src/main.js','utf8'));
  if (!existsSync('screenshots/1-arena.jpg')) {
    assert.equal(result.status,1);
    assert.match(result.stderr,/screenshots\/ holds no image/);
  } else assert.equal(result.status,0,result.stderr);
} finally { rmSync(out,{recursive:true,force:true}); }
const port = 18873;
const server = spawn(process.execPath,['serve.ts'],{env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
try {
  await new Promise((resolve,reject) => { server.stdout.once('data',resolve); server.once('exit',code => reject(new Error(`Server exited ${code}`))); setTimeout(()=>reject(new Error('Server start timeout')),5000).unref(); });
  const base = `http://127.0.0.1:${port}`;
  for (const path of ['/','/src/main.js','/src/style.css']) assert.equal((await fetch(base+path)).status,200,path);
  assert.match((await fetch(base+'/src/main.js')).headers.get('content-type'),/javascript/);
  for (const path of ['/missing','/%2e%2e%2fLICENSE','/src/%2e%2e/%2e%2e/LICENSE']) assert.equal((await fetch(base+path)).status,404,path);
  assert.equal((await fetch(base,{method:'POST'})).status,405);
  assert.equal((await fetch(base,{method:'HEAD'})).status,200);
  console.log('PASS: package copy, expected missing-screenshot error; server MIME, 404, traversal rejection, HEAD and method validation.');
} finally { server.kill(); }
