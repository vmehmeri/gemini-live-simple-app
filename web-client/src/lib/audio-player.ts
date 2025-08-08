export class AudioPlayer {
  private audioContext: AudioContext | null = null;
  private audioPlayerNode: AudioWorkletNode | null = null;
  private sampleRate = 24000; // PCM sample rate from server
  private isInitialized = false;

  constructor() {
    // Don't initialize here, wait for user interaction
  }

  async initialize() {
    if (this.isInitialized || typeof window === 'undefined') return;
    
    try {
      // Create AudioContext
      this.audioContext = new AudioContext({ sampleRate: this.sampleRate });
      
      // Load AudioWorklet module
      await this.audioContext.audioWorklet.addModule('/pcm-player-processor.js');
      
      // Create AudioWorkletNode
      this.audioPlayerNode = new AudioWorkletNode(this.audioContext, 'pcm-player-processor');
      
      // Connect to destination
      this.audioPlayerNode.connect(this.audioContext.destination);
      
      this.isInitialized = true;
      console.log('AudioPlayer initialized successfully');
    } catch (error) {
      console.error('Failed to initialize AudioPlayer:', error);
      throw error;
    }
  }

  async playPCM(base64Data: string) {
    if (!this.isInitialized) {
      await this.initialize();
    }
    
    if (!this.audioPlayerNode) return;

    // Decode base64 to binary
    const binaryString = atob(base64Data);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // Send the raw bytes buffer to the AudioWorklet
    // The worklet will convert to Int16Array and process
    this.audioPlayerNode.port.postMessage(bytes.buffer);
  }

  stop() {
    if (this.audioPlayerNode) {
      // Send end of audio command to clear the buffer
      this.audioPlayerNode.port.postMessage({ command: 'endOfAudio' });
    }
  }

  async resume() {
    if (this.audioContext?.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  disconnect() {
    if (this.audioPlayerNode) {
      this.audioPlayerNode.disconnect();
      this.audioPlayerNode = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    this.isInitialized = false;
  }
}