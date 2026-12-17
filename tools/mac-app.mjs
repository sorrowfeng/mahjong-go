// 为当前 Mac 构建本地可运行的应用。发布签名和公证不在此步骤进行。
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const run = (command, args) => execFileSync(command, args, {stdio: 'inherit'});
const icons = 'native/engine/mac/Assets.xcassets/AppIcon.appiconset';
const catalog = JSON.parse(readFileSync(icons + '/Contents.json', 'utf8'));
for (const {filename, size, scale} of catalog.images) {
  const pixels = parseInt(size, 10) * parseInt(scale, 10);
  run('sips', ['-z', String(pixels), String(pixels), 'branding/icon.png', '--out', icons + '/' + filename]);
}
const project = 'build/mac/proj';
const name = 'mahjong-go-desktop';
const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
run('xcodebuild', [
  '-quiet', '-project', project + '/mahjong-go.xcodeproj', '-scheme', name,
  '-configuration', 'Release', '-destination', 'platform=macOS,arch=' + arch,
  '-jobs', '6', 'ONLY_ACTIVE_ARCH=YES', 'CODE_SIGNING_ALLOWED=NO',
  // Creator 内置的 enoki 类型特化在新版 Apple Clang 下会触发此诊断。
  'OTHER_CPLUSPLUSFLAGS=$(inherited) -Wno-invalid-specialization', 'build',
]);
const app = project + '/Release/' + name + '.app';
if (!existsSync(app + '/Contents/MacOS/' + name)) throw Error('未找到 macOS 可执行文件');
const plist = app + '/Contents/Info.plist';
run('plutil', ['-replace', 'CFBundleName', '-string', '麻将消消乐', plist]);
run('plutil', ['-replace', 'NSHumanReadableCopyright', '-string', 'Mahjong Go', plist]);
run('codesign', ['--force', '--deep', '--sign', '-', app]);
run('codesign', ['--verify', '--strict', '--deep', app]);
console.log('Mac 本地构建完成', app);
