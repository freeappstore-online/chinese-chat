import { speechSecret } from './ai';
import { TurnDetector } from './turns';

export type Listener = {
  /** Stops the microphone; a sentence already spoken is still delivered. */
  stop: () => void;
  /** Ignores the microphone while the app itself is speaking. */
  mute: (muted: boolean) => void;
};

export type Handlers = {
  /** The words heard so far in the current turn; empty when there are none. */
  onPartial: (text: string) => void;
  /** A finished turn, and when it began. */
  onFinal: (text: string, at: number) => void;
  /** Listening ended by itself. */
  onLost: (message: string) => void;
};

type ServerEvent = { type: string; item_id?: string; delta?: string; transcript?: string; error?: { code?: string; message?: string } };

const TICK_MS = 50;
/** How long to wait for the last transcript after the microphone stops. */
const FINISH_MS = 4000;

/** Streams the microphone to OpenAI over WebRTC and reports what is said as it is said. */
export async function listen({ onPartial, onFinal, onLost }: Handlers): Promise<Listener> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  const audio = new AudioContext();
  const pc = new RTCPeerConnection();
  const events = pc.createDataChannel('oai-events');
  const turns = new TurnDetector();
  const open = new Map<string, { text: string; at: number; committed: boolean }>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    for (const track of stream.getTracks()) track.stop();
    void audio.close();
    pc.close();
    onPartial('');
  };
  const lost = (message: string) => {
    if (closed) return;
    close();
    if (!stopped) onLost(message);
  };
  const commit = () => {
    if (events.readyState === 'open') events.send(JSON.stringify({ type: 'input_audio_buffer.commit' }));
  };

  const item = (id: string) => {
    let entry = open.get(id);
    if (!entry) open.set(id, (entry = { text: '', at: Date.now(), committed: false }));
    return entry;
  };
  events.onmessage = ({ data }: MessageEvent<string>) => {
    if (closed) return;
    const event = JSON.parse(data) as ServerEvent;
    const id = event.item_id ?? '';
    switch (event.type) {
      case 'input_audio_buffer.committed':
        item(id).committed = true;
        break;
      case 'conversation.item.input_audio_transcription.delta': {
        const entry = item(id);
        entry.text += event.delta ?? '';
        if (!entry.committed) turns.heard(performance.now());
        onPartial(entry.text);
        break;
      }
      case 'conversation.item.input_audio_transcription.completed': {
        const { at } = item(id);
        open.delete(id);
        onPartial([...open.values()].at(-1)?.text ?? '');
        if (event.transcript?.trim()) onFinal(event.transcript.trim(), at);
        if (stopped && open.size === 0) close();
        break;
      }
      case 'conversation.item.input_audio_transcription.failed':
        open.delete(id);
        onPartial('');
        break;
      case 'error':
        // A turn too short to hold any audio is refused; nothing was said, so nothing is lost.
        if (event.error?.code !== 'input_audio_buffer_commit_empty') lost(event.error?.message ?? 'Speech recognition failed.');
        break;
    }
  };
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') lost('The connection dropped, so listening stopped.');
  };
  events.onclose = () => lost('Listening stopped. Tap the microphone to start again.');

  try {
    const [track] = stream.getAudioTracks();
    pc.addTrack(track!, stream);
    track!.onended = () => lost('The microphone was turned off.');

    const secret = await speechSecret();
    await pc.setLocalDescription();
    const response = await fetch('https://api.openai.com/v1/realtime/calls', {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/sdp' },
      body: pc.localDescription!.sdp,
    });
    if (!response.ok) throw new Error(`Speech recognition did not start (${response.status}).`);
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() });

    await audio.resume();
    const analyser = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const level = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
      if (turns.tick(level, performance.now())) commit();
    }, TICK_MS);
  } catch (error) {
    stopped = true;
    close();
    throw error;
  }

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      for (const track of stream.getTracks()) track.stop();
      if (turns.talking) commit();
      if (turns.talking || open.size > 0) setTimeout(close, FINISH_MS);
      else close();
    },
    mute(muted) {
      for (const track of stream.getTracks()) track.enabled = !muted;
    },
  };
}
