/**
 * 从现有源码与本地资源初始化缺失的 Creator 3.8 元数据。
 * 已有 .meta 由编辑器管理，不覆盖。--check 只检查引用。
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));
const namespace = Buffer.from(readJson('package.json').uuid.replaceAll('-', ''), 'hex');
const checkOnly = process.argv.includes('--check');
const assets = new Map();
const uuids = new Set();

// UUIDv5。只在首次导入时使用相对路径生成，移动资源时必须连同 .meta 一起移动。
function assetId(path) {
  const bytes = createHash('sha1').update(namespace).update(path).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return bytes.toString('hex').replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
}

function meta(uuid, importer, ver, files = [], userData = {}) {
  return { ver, importer, imported: true, uuid, files, subMetas: {}, userData };
}

function sprite(path, uuid) {
  const png = readFileSync(path);
  const w = png.readUInt32BE(16), h = png.readUInt32BE(20);
  const x = w / 2, y = h / 2;
  const displayName = basename(path, '.png');
  const image = meta(uuid, 'image', '1.0.27', ['.json', '.png'], {
    hasAlpha: [4, 6].includes(png[25]) || png.includes('tRNS'),
    type: 'sprite-frame', redirect: uuid + '@6c48a', fixAlphaTransparencyArtifacts: false,
  });
  function add(id, name, importer, ver, data) {
    image.subMetas[id] = { ...meta(uuid + '@' + id, importer, ver, ['.json'], data), id, name, displayName };
  }
  add('6c48a', 'texture', 'texture', '1.0.22', {
    wrapModeS: 'clamp-to-edge', wrapModeT: 'clamp-to-edge',
    minfilter: 'linear', magfilter: 'linear', mipfilter: 'none', anisotropy: 0,
    isUuid: true, imageUuidOrDatabaseUri: uuid, visible: false,
  });
  add('f9941', 'spriteFrame', 'sprite-frame', '1.0.12', {
    trimType: 'none', trimThreshold: 1, rotated: false,
    offsetX: 0, offsetY: 0, trimX: 0, trimY: 0, width: w, height: h, rawWidth: w, rawHeight: h,
    borderTop: 0, borderBottom: 0, borderLeft: 0, borderRight: 0,
    isUuid: true, imageUuidOrDatabaseUri: uuid + '@6c48a', atlasUuid: '',
    packable: true, pixelsToUnit: 100, pivotX: 0.5, pivotY: 0.5, meshType: 0,
    vertices: {
      rawPosition: [-x, -y, 0, x, -y, 0, -x, y, 0, x, y, 0],
      indexes: [0, 1, 2, 2, 1, 3],
      uv: [0, h, w, h, 0, 0, w, 0], nuv: [0, 0, 1, 0, 0, 1, 1, 1],
      minPos: [-x, -y, 0], maxPos: [x, y, 0],
    },
  });
  return image;
}

function generate(path, directory) {
  const uuid = assetId(path);
  if (directory) {
    const data = path === 'assets/resources' ? { isBundle: true, bundleName: 'resources', priority: 8, bundleConfigID: 'default' } : {};
    return meta(uuid, 'directory', '1.2.0', [], data);
  }
  switch (extname(path)) {
    case '.scene': return meta(uuid, 'scene', '1.1.50', ['.json']);
    case '.ts': return meta(uuid, 'typescript', '4.0.24');
    case '.mp3': return meta(uuid, 'audio-clip', '1.0.0', ['.json', '.mp3'], { downloadMode: 0 });
    case '.png': return sprite(path, uuid);
    default: throw Error('请使用 Creator 导入 ' + path);
  }
}

function scan(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name.endsWith('.meta')) continue;
    const path = folder + '/' + entry.name;
    const file = path + '.meta';
    if (!existsSync(file)) {
      assert(!checkOnly, '缺少 ' + file);
      writeFileSync(file, JSON.stringify(generate(path, entry.isDirectory()), null, 2) + '\n', { flag: 'wx' });
      console.log('+ ' + file);
    }
    const data = readJson(file);
    assert(data.uuid && !uuids.has(data.uuid), '无效或重复的 UUID ' + file);
    uuids.add(data.uuid);
    assets.set(path, data);
    if (entry.isDirectory()) scan(path);
  }
}

scan('assets');
if (checkOnly) {
  assert(assets.get('assets/resources').userData.isBundle);
  const tracks = Array.from({ length: 9 }, (_, i) => 'track' + i);
  for (const name of [...tracks, 'tap', 'miss', 'match0', 'match1', 'match2', 'match3', 'win',
    'deal', 'tile', 'slide', 'undo', 'shuffle', 'hint', 'hammer', 'tick']) {
    const file = 'assets/resources/audio/' + name + '.mp3';
    assert.equal(assets.get(file)?.importer, 'audio-clip', file);
  }
  for (const key of ['lake', 'title', 'ivory', 'honey']) {
    const file = 'assets/resources/art/' + key + '.png';
    assert.equal(assets.get(file)?.importer, 'image', file);
  }
  for (const [path, asset] of assets) {
    if (!path.startsWith('assets/resources/') || !path.endsWith('.png')) continue;
    const frame = asset.subMetas.f9941;
    assert.equal(frame?.name, 'spriteFrame', path);
    assert.equal(asset.userData.redirect, asset.subMetas['6c48a'].uuid, path);
    assert.equal(frame.userData.imageUuidOrDatabaseUri, asset.subMetas['6c48a'].uuid, path);
  }
  // 脚本类名由 UUID 前 5 个十六进制字符和剩余 27 位的 Base64 编码组成。
  const entry = assets.get('assets/scripts/MahjongGame.ts');
  assert.equal(entry?.importer, 'typescript', '缺少 MahjongGame 脚本');
  const uuid = entry.uuid.replaceAll('-', '');
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let script = uuid.slice(0, 5);
  for (let i = 5; i < 32; i += 3) {
    const n = parseInt(uuid.slice(i, i + 3), 16);
    script += chars[n >> 6] + chars[n & 63];
  }
  const scene = readJson('assets/Game.scene');
  const ref = value => scene[value.__id__];
  const root = ref(scene[0].scene);
  assert.equal(root._id, assets.get('assets/Game.scene').uuid);
  const canvas = scene.find(item => item.__type__ === 'cc.Canvas');
  const node = ref(canvas.node);
  const camera = ref(canvas._cameraComponent);
  assert(root._children.map(ref).includes(node) && node._active && canvas._enabled, '未启用 Canvas');
  assert(camera.__type__ === 'cc.Camera' && camera._enabled && ref(camera.node)._active, '未启用相机');
  assert(camera._visibility & node._layer, 'Canvas 不在相机可见层');
  assert(node._components.map(ref).some(c => c.__type__ === script && c._enabled && ref(c.node) === node),
    'Game.scene 未绑定 MahjongGame');
  console.log('Creator 元数据与场景引用检查通过，资源数 ' + assets.size);
}
