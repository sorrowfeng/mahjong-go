// Creator 命令行构建工程。签名、编译和发布由各原生平台的工具负责。
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('..', import.meta.url));
const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const version = read('package.json').creator.version;
const scene = read('assets/Game.scene.meta').uuid;
const target = process.argv[2];
if (!['ios', 'android'].includes(target)) throw new Error('请指定 ios 或 android。');
const macPaths = ['/Applications/Cocos/Creator', '/Applications/CocosCreator/Creator']
  .map(dir => dir + '/' + version + '/CocosCreator.app/Contents/MacOS/CocosCreator');
const executable = process.env.COCOS_CREATOR || macPaths.find(path => existsSync(path));
if (!executable || !existsSync(executable)) {
  console.error('未找到 Creator ' + version + '。请用 COCOS_CREATOR 指定编辑器可执行文件的完整路径。');
  process.exit(1);
}
const build = spawnSync(executable, ['--project', project, '--build',
  'platform=' + target + ';startScene=' + scene + ';debug=true'], {cwd: project, stdio: 'inherit'});
if (build.error) throw build.error;
// Creator 3.8 的构建成功退出码为 36。普通退出不能视为已完成构建。
if (build.status !== 36) {
  console.error('Creator 未报告构建成功，退出状态为 ' + (build.signal || build.status));
  process.exit(1);
}
