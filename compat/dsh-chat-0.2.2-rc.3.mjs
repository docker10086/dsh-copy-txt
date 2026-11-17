#!/usr/bin/env node
// Opt-in compatibility shim: adds a Chat file-card outlet to one tested DSH artifact.
// No lifecycle hook calls this script. Never patch an unknown version or file.
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { Script } from 'node:vm';

const packageName = '@deepseek-ai/dsh-client-ui-chat';
const version = '0.2.2-rc.3';
const originalHash = '8f2ed1c092f54fa720424c65fbf18b838d12edc6e73f4fa1e212a1b688934105';
const patchedHash = 'ce39af1d7e96ae6152fe880f95fb8ce6d2331512ae560d7a38a9e35ffea5520f';
const sha = data => createHash('sha256').update(data).digest('hex');
const slot = 'conversation.chat.user.file';
const bt = text => text.replaceAll('~', '\x60');
function exact(source, before, after) {
  const index = source.indexOf(before);
  if (index < 0 || source.indexOf(before, index + before.length) >= 0) throw new Error('Chat anchor mismatch');
  return source.slice(0, index) + after + source.slice(index + before.length);
}

function patch(input) {
  const before = input.toString('utf8');
  let s = before.replaceAll('\r\n', '\n');
  s = exact(s, 'function UserContent({content,loadImage,facts,interactive=false,ellipsis=false,renderSlot,renderFactorySlot,t})',
    'function UserContent({content,loadImage,facts,interactive=false,ellipsis=false,renderSlot,renderFactorySlot,renderSlotChain,messageSeq,t})');
  const start = bt(':(0,react_jsx_runtime.jsxs)(~span~,{className:MessageItem_module_css_default.fileCard,title:attachment.file.name,children:[');
  const end = bt('},~file:${index}~))}),showBubble');
  const a = s.indexOf(start), b = s.indexOf(end, a);
  if (a < 0 || b < 0 || b - a > 2000) throw new Error('Chat file card shape changed');
  const original = s.slice(a + 1, b + end.indexOf('))'));
  s = exact(s, ':' + original + '))}),showBubble', `:(()=>{const card=${original});return Number.isSafeInteger(messageSeq)?(0,react_jsx_runtime.jsx)(react.Fragment,{children:renderSlotChain('${slot}',{file:attachment.file,card,messageSeq},{fallback:card})},'preview:'+index):card})())}),showBubble`);
  s = exact(s, bt('renderFactorySlot(~conversation.chat.user.content~,{content:prepared,loadImage,facts,interactive})'),
    bt('renderFactorySlot(~conversation.chat.user.content~,{content:prepared,loadImage,facts,interactive,messageSeq:node.data.seq})'));
  s = exact(s, bt('name:~conversation.chat.user.content~,scope:~session~,locale:NS,children:{"conversation.chat.user.images":{kind:~single~,scope:~session~}}'),
    bt('name:~conversation.chat.user.content~,scope:~session~,locale:NS,children:{"conversation.chat.user.images":{kind:~single~,scope:~session~},"'+slot+'":{kind:~chain~,scope:~session~}}'));
  const result = before.includes('\r\n') ? s.replaceAll('\n', '\r\n') : s;
  new Script(result, { filename: 'client.js' });
  if (sha(result) !== patchedHash) throw new Error('Generated Chat patch failed its expected SHA-256 check');
  return result;
}

function replace(file, expected, contents) {
  const temp = `${file}.copy-txt-${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, contents, { flag: 'wx', mode: fs.statSync(file).mode & 0o777 });
    if (sha(fs.readFileSync(file)) !== expected) throw new Error('Chat client was changed concurrently');
    fs.renameSync(temp, file);
  } finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}

function run([operation, directory, ...rest]) {
  if (rest.length || !directory || !['--check', '--apply', '--revert'].includes(operation)) {
    throw new Error('Usage: node compat/dsh-chat-0.2.2-rc.3.mjs [--check|--apply|--revert] <dsh-client-ui-chat package directory>');
  }
  const root = fs.realpathSync(directory);
  const meta = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (meta.name !== packageName || meta.version !== version) throw new Error(`Only ${packageName}@${version} is supported`);
  const file = path.join(root, 'lib', 'client.js');
  if (fs.realpathSync(file) !== file) throw new Error('Chat client resolves outside its expected package path');
  const backup = `${file}.copy-txt-preview.bak`;
  const contents = fs.readFileSync(file);
  const hash = sha(contents);
  if (hash !== originalHash && hash !== patchedHash) throw new Error('Unknown Chat client SHA-256; no change made');
  if (operation === '--check') {
    if (hash === originalHash) patch(contents);
    console.log(hash === patchedHash ? 'Preview outlet already installed.' : 'Compatible unpatched Chat client.');
  } else if (operation === '--apply' && hash === originalHash) {
    const updated = patch(contents);
    if (fs.existsSync(backup)) {
      if (sha(fs.readFileSync(backup)) !== originalHash) throw new Error('Existing backup SHA-256 does not match');
    } else fs.copyFileSync(file, backup, fs.constants.COPYFILE_EXCL);
    if (sha(fs.readFileSync(backup)) !== originalHash) throw new Error('Backup SHA-256 does not match');
    replace(file, originalHash, updated);
    console.log('Preview outlet installed. Restart DeepSeek Harness.');
  } else if (operation === '--revert' && hash === patchedHash) {
    const saved = fs.readFileSync(backup);
    if (sha(saved) !== originalHash) throw new Error('Backup SHA-256 does not match');
    replace(file, patchedHash, saved);
    console.log('Chat client restored. Restart DeepSeek Harness.');
  } else console.log(operation === '--apply' ? 'Preview outlet already installed.' : 'Chat client already unpatched.');
}

try { run(process.argv.slice(2)); }
catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
