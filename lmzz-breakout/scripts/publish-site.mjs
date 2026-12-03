import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectDir = fileURLToPath(new URL('../', import.meta.url));
const host = 'tencent';
const sshOptions = ['-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=10'];
const uploadPattern = /^\/tmp\/lmzz-breakout\.[A-Za-z0-9]{10}$/;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: projectDir,
    encoding: 'utf8',
    stdio: 'inherit',
    windowsHide: true,
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} 执行失败（${result.signal ?? result.status}）`);
  }
  return result.stdout;
}

function publish() {
  const npm = process.env.npm_execpath;
  if (!npm) throw new Error('请运行 npm run publish:site');

  const activation = readFileSync(new URL('./activate-site.sh', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const tempRoot = realpathSync(tmpdir());
  const temp = mkdtempSync(join(tempRoot, 'lmzz-breakout-'));
  const dist = join(temp, 'dist');
  const archive = join(temp, 'breakout.tar.gz');
  let upload;
  try {
    run(process.execPath, [npm, 'run', 'build', '--', '--outDir', dist]);
    run('tar', ['-czf', archive, '-C', dist, 'index.html', 'lmzz-breakout-assets']);
    const checksum = createHash('sha256').update(readFileSync(archive)).digest('hex');
    upload = run('ssh', [...sshOptions, host, 'mktemp -d /tmp/lmzz-breakout.XXXXXXXXXX'], {
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim();
    if (!uploadPattern.test(upload)) throw new Error('服务器返回的临时目录无效');

    run('scp', [...sshOptions, archive, `${host}:${upload}/breakout.tar.gz`]);
    run('ssh', [...sshOptions, host, `sudo -n /bin/bash -s -- ${upload} ${checksum}`], {
      input: activation,
      stdio: ['pipe', 'inherit', 'inherit'],
    });
  } finally {
    if (uploadPattern.test(upload)) {
      try {
        run('ssh', [...sshOptions, host, `rm -f -- ${upload}/breakout.tar.gz && rmdir -- ${upload}`]);
      } catch {
        console.warn(`服务器临时目录待清理：${upload}`);
      }
    }
    try {
      if (dirname(realpathSync(temp)) !== tempRoot) throw new Error('临时目录不在预期位置');
      rmSync(temp, { recursive: true, force: true });
    } catch (error) {
      console.warn(`本机临时目录待清理：${temp}（${error.message}）`);
    }
  }

  console.log('已发布 https://lmzz.top/');
}

try {
  publish();
} catch (error) {
  console.error(`发布失败：${error.message}`);
  process.exitCode = 1;
}
