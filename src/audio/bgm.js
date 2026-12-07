/**
 * 圣诞英文歌背景音乐与实时节拍频谱分析器 (Web Audio AnalyserNode)
 * - 实时提取低中频律动能量 getBeatLevel() (0.0 ~ 1.0)，驱动 3D 圣诞树星光与心形树顶随音乐节拍呼吸
 * - 内置水晶流星许愿音效与魔法翻牌晶莹声效
 */

export class RomanticBgm {
  constructor(options = {}, onStateChange = null) {
    this.enabled = options.enableMusic !== false;
    this.customAudioUrl = options.customAudioUrl || './assets/audio/last-christmas.mp3';
    this.onStateChange = onStateChange;

    this.ctx = null;
    this.analyser = null;
    this.freqData = null;
    this.mediaSource = null;

    this.isPlaying = false;
    this.isMuted = false;
    this.smoothedBeat = 0;
    this.audioEl = null;

    if (this.enabled && this.customAudioUrl) {
      this.audioEl = new Audio(this.customAudioUrl);
      this.audioEl.loop = true;
      this.audioEl.preload = 'auto';
      this.audioEl.volume = 0.56;
      this.audioEl.crossOrigin = 'anonymous';
    }
  }

  ensureAudioGraph() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.audioEl && !this.mediaSource) {
      try {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.8;
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

        this.mediaSource = this.ctx.createMediaElementSource(this.audioEl);
        this.mediaSource.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);
      } catch {
        // 某些环境重复绑定回退默认输出
      }
    }
  }

  async start() {
    if (!this.enabled || this.isPlaying) return true;

    if (this.audioEl) {
      try {
        this.ensureAudioGraph();
        if (this.ctx?.state === 'suspended') {
          await this.ctx.resume().catch(() => {});
        }
        this.audioEl.muted = this.isMuted;
        await this.audioEl.play();
        this.isPlaying = true;
        this.notify();
        return true;
      } catch {
        this.notify();
        return false;
      }
    }
    return false;
  }

  /** 返回 0.0 ~ 1.0 平滑音乐律动强度，用于驱动树体辉光与粒子心跳 */
  getBeatLevel(elapsedTime = 0) {
    if (this.isPlaying && !this.isMuted && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      // 取前 12 个低中频段计算鼓点与主旋律能量
      let sum = 0;
      const bins = Math.min(12, this.freqData.length);
      for (let i = 0; i < bins; i++) {
        sum += this.freqData[i];
      }
      const raw = Math.min(1, Math.max(0, (sum / (bins * 255) - 0.18) * 1.9));
      this.smoothedBeat += (raw - this.smoothedBeat) * 0.22;
      return this.smoothedBeat;
    }
    // 静音或未播放时保持柔和自然呼吸曲线
    return 0.18 + 0.12 * Math.sin(elapsedTime * 2.2);
  }

  playSparkleBurst() {
    this.playChordArpeggio([76, 79, 83, 88, 91, 95], 46, 0.028);
  }

  playWishLaunchSound() {
    this.playChordArpeggio([72, 76, 79, 84, 88, 91, 96, 100], 52, 0.036);
  }

  playFlipSound() {
    this.playChordArpeggio([84, 91], 40, 0.024);
  }

  playChordArpeggio(notes, stepMs = 48, vol = 0.03) {
    if (this.isMuted) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state !== 'running') return;
      notes.forEach((midi, idx) => {
        setTimeout(() => this.playChime(midi, 0.55, vol), idx * stepMs);
      });
    } catch {
      // 忽略自动播放限制
    }
  }

  playChime(midi, durationSec, volume = 0.04) {
    if (!this.ctx || this.isMuted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  async toggleMute() {
    if (!this.isPlaying) {
      this.isMuted = false;
      await this.start();
      return this.isMuted;
    }
    this.isMuted = !this.isMuted;
    if (this.audioEl) {
      this.audioEl.muted = this.isMuted;
    }
    this.notify();
    return this.isMuted;
  }

  notify() {
    this.onStateChange?.({
      isPlaying: this.isPlaying,
      isMuted: this.isMuted,
    });
  }
}
