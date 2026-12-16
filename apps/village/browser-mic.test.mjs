import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function createBridge() {
  const window = new EventTarget();
  const document = new EventTarget();
  const pending = [];
  const nodes = [];
  const context = {
    window,
    document,
    btoa,
    navigator: {
      mediaDevices: {
        getUserMedia: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
      },
    },
    AudioContext: class {
      audioWorklet = { addModule: async () => {} };
      createMediaStreamSource() {
        return { connect: (node) => node, disconnect() {} };
      }
      async resume() {}
      async close() {}
    },
    AudioWorkletNode: class {
      constructor() {
        nodes.push(this);
      }
      port = {};
      connect() {}
      disconnect() {}
      emit(value) {
        this.port.onmessage({ data: new Uint8Array(1600).fill(value).buffer });
      }
    },
  };
  window.AudioWorkletNode = context.AudioWorkletNode;
  vm.runInNewContext(readFileSync(new URL('./browser-mic.mjs', import.meta.url), 'utf8'), context);
  function grant() {
    const track = {
      stopped: false,
      stop() {
        this.stopped = true;
      },
    };
    pending.shift().resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
    return track;
  }
  return { window, document, mic: window.hollowMic, pending, nodes, grant };
}

test('late microphone permission cannot start an abandoned hold or replace a newer one', async () => {
  const { mic, grant, nodes, window } = createBridge();
  const first = mic.start(true);
  window.dispatchEvent(new Event('pointerup'));
  const second = mic.start(false);
  const old = grant();
  await first;
  assert.ok(old.stopped);
  assert.equal(nodes.length, 0);
  const active = grant();
  await second;
  assert.equal(active.stopped, false);
  assert.equal(nodes.length, 1);
  window.dispatchEvent(new Event('blur'));
  assert.ok(active.stopped);
  nodes[0].emit(2);
  assert.equal(mic.read(), '');
});

test('hands-free capture survives pointer releases and mute discards queued speech', async () => {
  const { mic, grant, nodes, window } = createBridge();
  const pending = mic.start(false);
  const track = grant();
  await pending;
  window.dispatchEvent(new Event('pointerup'));
  nodes[0].emit(1);
  assert.equal(mic.read().length, 2136);
  nodes[0].emit(2);
  mic.stop();
  assert.ok(track.stopped);
  assert.equal(mic.read(), '');
});

test('microphone errors recover and hiding the page drops all queued speech', async () => {
  const { mic, grant, nodes, document, pending } = createBridge();
  const first = mic.start(true);
  pending.shift().reject(Error('denied'));
  await first;
  assert.match(mic.error(), /permission/);
  const second = mic.start(true);
  const active = grant();
  await second;
  assert.equal(mic.error(), '');
  for (let value = 1; value <= 8; value++) nodes[0].emit(value);
  assert.deepEqual(Buffer.from(mic.read(), 'base64'), Buffer.alloc(1600, 5));
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  assert.ok(active.stopped);
  assert.equal(mic.read(), '');
});

test('the browser worklet emits exactly twenty complete PCM frames per second at common mix rates', () => {
  for (const sampleRate of [44100, 48000]) {
    let Processor;
    const frames = [];
    vm.runInNewContext(readFileSync(new URL('./mic.worklet.js', import.meta.url), 'utf8'), {
      AudioWorkletProcessor: class {
        port = { postMessage: (data) => frames.push(new Int16Array(data)) };
      },
      sampleRate,
      registerProcessor: (name, cls) => {
        assert.equal(name, 'party-mic');
        Processor = cls;
      },
    });
    const worklet = new Processor();
    worklet.process([[]]);
    for (let i = 0; i < sampleRate; i += 128)
      worklet.process([[new Float32Array(Math.min(128, sampleRate - i)).fill(0.5)]]);
    assert.equal(frames.length, 20);
    for (const frame of frames) {
      assert.equal(frame.length, 800);
      assert.ok(frame.every((value) => value === 16383));
    }
  }
});
