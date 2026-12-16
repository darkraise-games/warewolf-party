// Only a pointer hold ends on pointerup. Keyboard holds and open mic stop via the game.
// Late permission grants cannot restore capture after mute, focus loss or departure.
let active = null;
let failure = '';

function stop() {
  const old = active;
  active = null;
  if (!old) return;
  old.node?.disconnect();
  old.source?.disconnect();
  old.stream?.getTracks().forEach((track) => track.stop());
  old.context?.close().catch(() => {});
}

async function start(pointer) {
  stop();
  failure = '';
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) {
    failure = 'Microphone access needs HTTPS or localhost in a supported browser.';
    return;
  }
  const session = { frames: [], pointer };
  active = session;
  try {
    const context = new AudioContext();
    session.context = context;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
    });
    if (active !== session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    session.stream = stream;
    stream.getAudioTracks()[0].onended = () => {
      if (session === active) {
        failure = 'The microphone disconnected.';
        stop();
      }
    };
    await context.audioWorklet.addModule('./index.voice.worklet.js');
    if (active !== session) return;
    const node = new AudioWorkletNode(context, 'party-mic');
    session.node = node;
    node.port.onmessage = ({ data }) => {
      if (active !== session) return;
      if (session.frames.length >= 4) session.frames.shift();
      session.frames.push(btoa(String.fromCharCode(...new Uint8Array(data))));
    };
    session.source = context.createMediaStreamSource(stream);
    session.source.connect(node).connect(context.destination);
    await context.resume();
  } catch {
    if (active === session) {
      failure = 'Microphone unavailable. Check browser permissions or keep listening.';
      stop();
    }
  }
}

window.hollowMic = {
  start,
  stop,
  read: () => active?.frames.shift() ?? '',
  error: () => failure,
};
for (const event of ['blur', 'pagehide']) window.addEventListener(event, stop);
for (const event of ['pointercancel', 'pointerup'])
  window.addEventListener(event, () => {
    if (active?.pointer) stop();
  });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stop();
});
