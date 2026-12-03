/* ==========================================================================
   Audio Playback & Live Microphone Recording Engine
   - Plays real recorded/uploaded Blob audio cleanly via HTMLAudioElement
   - Plays a serene contemplative ambient soundscape for sample tracks
     so visitors can immediately experience the listening sanctuary
   - Captures real microphone audio via MediaRecorder + live canvas waveform
   ========================================================================== */

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

class AmbientSampleSynth {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.nodes = [];
    this.isPlaying = false;
  }

  start(preset = 'skyMorning') {
    this.stop();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.setValueAtTime(0.0001, this.ctx.currentTime);
    this.master.gain.exponentialRampToValueAtTime(0.16, this.ctx.currentTime + 1.4);
    this.master.connect(this.ctx.destination);

    // Warm contemplative chords (soft sine + gentle lowpass warmth)
    const chords = {
      skyMorning: [220.0, 277.18, 329.63, 440.0],     // A major airy
      warmStory: [196.0, 246.94, 293.66, 392.0],      // G major warm
      goldenMemory: [174.61, 220.0, 261.63, 329.63],  // Fmaj7 nostalgic
      sereneMunajat: [164.81, 246.94, 293.66, 369.99] // Em9 contemplative
    };
    const freqs = chords[preset] || chords.skyMorning;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    filter.connect(this.master);

    freqs.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;

      // Subtle breathing LFO on amplitude
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.value = 0.12 + idx * 0.04;
      lfoGain.gain.value = 0.05;

      gain.gain.value = idx === 0 ? 0.28 : 0.16;
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);

      osc.connect(gain);
      gain.connect(filter);

      osc.start();
      lfo.start();
      this.nodes.push(osc, lfo, gain, lfoGain);
    });

    this.isPlaying = true;
  }

  stop() {
    if (this.ctx) {
      try {
        if (this.master) {
          this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
        }
        const ctxRef = this.ctx;
        setTimeout(() => {
          try { ctxRef.close(); } catch (_) {}
        }, 260);
      } catch (_) {}
    }
    this.ctx = null;
    this.master = null;
    this.nodes = [];
    this.isPlaying = false;
  }
}

export class SanctuaryAudioPlayer {
  constructor(onStateChange) {
    this.onStateChange = onStateChange;
    this.audioEl = new Audio();
    this.audioEl.preload = 'metadata';
    this.synth = new AmbientSampleSynth();

    this.currentTrack = null;
    this.currentObjectUrl = null;
    this.isPlaying = false;
    this.currentTime = 0;
    this.duration = 0;
    this.playbackRate = 1;
    this.sampleTimer = null;

    this.audioEl.addEventListener('timeupdate', () => {
      if (!this.currentTrack || (this.currentTrack.isSample && !this.currentTrack.audioUrl && !this.currentTrack.audioBlob)) return;
      this.currentTime = this.audioEl.currentTime;
      if (isFinite(this.audioEl.duration) && this.audioEl.duration > 0) {
        this.duration = this.audioEl.duration;
      }
      this.emit();
    });

    this.audioEl.addEventListener('ended', () => {
      this.isPlaying = false;
      this.currentTime = 0;
      this.emit();
    });
  }

  emit() {
    this.onStateChange?.({
      track: this.currentTrack,
      isPlaying: this.isPlaying,
      currentTime: this.currentTime,
      duration: this.duration,
      playbackRate: this.playbackRate
    });
  }

  playTrack(track) {
    if (!track) return;

    // Toggle if same track
    if (this.currentTrack && this.currentTrack.id === track.id) {
      if (this.isPlaying) {
        this.pause();
      } else {
        this.resume();
      }
      return;
    }

    this.stop();
    this.currentTrack = track;
    this.currentTime = 0;
    this.duration = track.duration || 60;

    if (track.audioBlob instanceof Blob || track.audioUrl || track.audioDataUrl) {
      if (track.audioBlob instanceof Blob) {
        this.currentObjectUrl = URL.createObjectURL(track.audioBlob);
        this.audioEl.src = this.currentObjectUrl;
      } else {
        this.audioEl.src = track.audioUrl || track.audioDataUrl;
      }
      this.audioEl.playbackRate = this.playbackRate;
      this.audioEl.play().then(() => {
        this.isPlaying = true;
        this.emit();
      }).catch(() => {
        this.isPlaying = false;
        this.emit();
      });
    } else {
      // Sample ambient meditative preview
      this.synth.start(track.samplePreset);
      this.isPlaying = true;
      this.startSampleTicker();
      this.emit();
    }
  }

  startSampleTicker() {
    clearInterval(this.sampleTimer);
    this.sampleTimer = setInterval(() => {
      if (!this.isPlaying || !this.currentTrack?.isSample) return;
      this.currentTime += 0.25 * this.playbackRate;
      if (this.currentTime >= this.duration) {
        this.currentTime = 0;
        this.pause();
      } else {
        this.emit();
      }
    }, 250);
  }

  pause() {
    if (!this.currentTrack) return;
    if (this.currentTrack.isSample && !this.currentTrack.audioBlob && !this.currentTrack.audioUrl) {
      this.synth.stop();
      clearInterval(this.sampleTimer);
    } else {
      this.audioEl.pause();
    }
    this.isPlaying = false;
    this.emit();
  }

  resume() {
    if (!this.currentTrack) return;
    if (this.currentTrack.isSample && !this.currentTrack.audioBlob && !this.currentTrack.audioUrl) {
      this.synth.start(this.currentTrack.samplePreset);
      this.isPlaying = true;
      this.startSampleTicker();
      this.emit();
    } else {
      this.audioEl.playbackRate = this.playbackRate;
      this.audioEl.play().then(() => {
        this.isPlaying = true;
        this.emit();
      });
    }
  }

  seek(timeSeconds) {
    if (!this.currentTrack) return;
    const clamped = Math.max(0, Math.min(this.duration, timeSeconds));
    this.currentTime = clamped;
    if (!this.currentTrack.isSample || this.currentTrack.audioBlob || this.currentTrack.audioUrl) {
      this.audioEl.currentTime = clamped;
    }
    this.emit();
  }

  skip(delta) {
    this.seek(this.currentTime + delta);
  }

  cycleSpeed() {
    const speeds = [1, 1.25, 1.5, 0.85];
    const nextIdx = (speeds.indexOf(this.playbackRate) + 1) % speeds.length;
    this.playbackRate = speeds[nextIdx];
    if (!this.currentTrack?.isSample || this.currentTrack?.audioBlob || this.currentTrack?.audioUrl) {
      this.audioEl.playbackRate = this.playbackRate;
    }
    this.emit();
  }

  stop() {
    clearInterval(this.sampleTimer);
    this.synth.stop();
    this.audioEl.pause();
    this.audioEl.src = '';
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    this.isPlaying = false;
    this.currentTrack = null;
    this.currentTime = 0;
    this.duration = 0;
    this.emit();
  }
}

/* --------------------------------------------------------------------------
   Voice Recorder Controller (Web MediaRecorder + Live Canvas Waveform)
   -------------------------------------------------------------------------- */
export class VoiceRecorderController {
  constructor(canvasEl, onUpdate) {
    this.canvas = canvasEl;
    this.onUpdate = onUpdate;
    this.mediaRecorder = null;
    this.stream = null;
    this.chunks = [];
    this.audioCtx = null;
    this.analyser = null;
    this.animFrame = null;
    this.timerInterval = null;

    this.state = 'idle'; // idle | recording | paused | ready
    this.elapsedSec = 0;
    this.recordedBlob = null;
    this.recordedPeaks = [];
  }

  async start() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('UNSUPPORTED');
    }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.recordedPeaks = [];
    this.elapsedSec = 0;
    this.recordedBlob = null;

    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus'
      : MediaRecorder.isTypeSupported('audio/mp4')
      ? 'audio/mp4'
      : '';

    this.mediaRecorder = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.mediaRecorder.onstop = () => {
      const type = this.mediaRecorder?.mimeType || 'audio/webm';
      this.recordedBlob = new Blob(this.chunks, { type });
      this.cleanupStream();
      this.state = 'ready';
      this.onUpdate({
        state: this.state,
        elapsedSec: Math.max(1, this.elapsedSec),
        blob: this.recordedBlob,
        waveform: normalizeWaveform(this.recordedPeaks, 30)
      });
    };

    // Live audio analyser for smooth waveform visualizer
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    this.audioCtx = new AudioCtx();
    const source = this.audioCtx.createMediaStreamSource(this.stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 128;
    source.connect(this.analyser);

    this.mediaRecorder.start(250);
    this.state = 'recording';

    this.timerInterval = setInterval(() => {
      if (this.state === 'recording') {
        this.elapsedSec += 1;
        this.onUpdate({ state: this.state, elapsedSec: this.elapsedSec });
      }
    }, 1000);

    this.drawWave();
    this.onUpdate({ state: this.state, elapsedSec: 0 });
  }

  pause() {
    if (this.mediaRecorder && this.state === 'recording') {
      this.mediaRecorder.pause();
      this.state = 'paused';
      this.onUpdate({ state: this.state, elapsedSec: this.elapsedSec });
    }
  }

  resume() {
    if (this.mediaRecorder && this.state === 'paused') {
      this.mediaRecorder.resume();
      this.state = 'recording';
      this.onUpdate({ state: this.state, elapsedSec: this.elapsedSec });
    }
  }

  stop() {
    clearInterval(this.timerInterval);
    cancelAnimationFrame(this.animFrame);
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop();
    }
  }

  reset() {
    clearInterval(this.timerInterval);
    cancelAnimationFrame(this.animFrame);
    this.cleanupStream();
    this.state = 'idle';
    this.elapsedSec = 0;
    this.recordedBlob = null;
    this.recordedPeaks = [];
    this.clearCanvas();
    this.onUpdate({ state: 'idle', elapsedSec: 0, blob: null });
  }

  cleanupStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.audioCtx) {
      try { this.audioCtx.close(); } catch (_) {}
      this.audioCtx = null;
    }
  }

  clearCanvas() {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  drawWave() {
    if (!this.canvas || !this.analyser) return;
    const ctx = this.canvas.getContext('2d');
    const data = new Uint8Array(this.analyser.frequencyBinCount);

    const render = () => {
      if (this.state !== 'recording' && this.state !== 'paused') return;
      this.animFrame = requestAnimationFrame(render);
      this.analyser.getByteFrequencyData(data);

      const { width, height } = this.canvas;
      ctx.clearRect(0, 0, width, height);

      const barCount = 36;
      const gap = 4;
      const barWidth = (width - gap * (barCount - 1)) / barCount;
      let frameAvg = 0;

      for (let i = 0; i < barCount; i++) {
        const val = data[i % data.length] || 0;
        frameAvg += val;
        const norm = this.state === 'paused' ? 0.14 : Math.max(0.14, val / 255);
        const barH = norm * (height - 14);
        const x = i * (barWidth + gap);
        const y = (height - barH) / 2;

        ctx.fillStyle = this.state === 'recording' ? '#2B6294' : '#8EC0E6';
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, 4);
        ctx.fill();
      }

      if (this.state === 'recording') {
        const peak = Math.min(95, Math.max(20, Math.round((frameAvg / barCount) * 0.65)));
        this.recordedPeaks.push(peak);
      }
    };

    render();
  }
}

export function normalizeWaveform(rawPeaks, targetBars = 30) {
  if (!rawPeaks || rawPeaks.length === 0) {
    return Array.from({ length: targetBars }, (_, i) =>
      Math.round(32 + Math.abs(Math.sin(i * 0.55)) * 52)
    );
  }
  const result = [];
  const step = rawPeaks.length / targetBars;
  for (let i = 0; i < targetBars; i++) {
    const idx = Math.min(rawPeaks.length - 1, Math.floor(i * step));
    result.push(Math.max(20, Math.min(94, rawPeaks[idx])));
  }
  return result;
}
