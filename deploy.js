#!/usr/bin/env node
// npm run deploy 仅请求重建远端已推送的 codex/web，不上传本地工作区。
const { execFileSync } = require('node:child_process');

const pages = 'repos/sorrowfeng/mahjong-go/pages';
function api(...args) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', stdio: 'pipe' });
}

try {
  const { source, build_type } = JSON.parse(api(pages));
  if (build_type !== 'legacy' || source?.branch !== 'codex/web' || source.path !== '/') {
    console.error('Pages 发布源不是 codex/web 根目录，已取消重建。');
    process.exitCode = 1;
  } else {
    api('-X', 'POST', pages + '/builds', '--silent');
    console.log('已请求 GitHub Pages 重建远端 codex/web。');
  }
} catch {
  console.error('请求 GitHub Pages 失败，请检查 gh 安装、登录状态和仓库 Pages 权限。');
  process.exitCode = 1;
}
