export class AudioRecorder {
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private audioRecorderNode: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private onDataCallback: ((data: string) => void) | null = null;
  private audioBuffer: Uint8Array[] = [];
  private bufferTimer: NodeJS.Timeout | null = null;
  private isInitialized = false;
  private isPaused = false;

  async getMicrophones(): Promise<MediaDeviceInfo[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter(device => device.kind === 'audioinput');
  }

  async startRecording(deviceId?: string, onData?: (data: string) => void) {
    this.onDataCallback = onData || null;

    const constraints: MediaStreamConstraints = {
      audio: deviceId ? { deviceId, channelCount: 1 } : { channelCount: 1 }
    };

    try {
      // Get microphone access
      this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      
      // Create AudioContext with 16kHz for recording (to match old implementation)
      this.audioContext = new AudioContext({ sampleRate: 16000 });
      console.log("AudioContext sample rate:", this.audioContext.sampleRate);
      
      // Load AudioWorklet module
      if (!this.isInitialized) {
        await this.audioContext.audioWorklet.addModule('/pcm-recorder-processor.js');
        this.isInitialized = true;
      }
      
      // Create source from microphone
      this.source = this.audioContext.createMediaStreamSource(this.mediaStream);
      
      // Create AudioWorkletNode
      this.audioRecorderNode = new AudioWorkletNode(
        this.audioContext,
        'pcm-recorder-processor'
      );
      
      // Handle audio data from worklet
      this.audioRecorderNode.port.onmessage = (event) => {
        const pcmData = this.convertFloat32ToPCM(event.data);
        this.audioBuffer.push(new Uint8Array(pcmData));
        
        // Start buffering timer if not already running
        if (!this.bufferTimer) {
          this.bufferTimer = setInterval(() => this.sendBufferedAudio(), 200); // 0.2 seconds
        }
      };
      
      // Connect microphone to worklet
      this.source.connect(this.audioRecorderNode);
      
    } catch (error) {
      console.error('Error starting recording:', error);
      throw error;
    }
  }

  pauseRecording() {
    // Stop buffering timer
    if (this.bufferTimer) {
      clearInterval(this.bufferTimer);
      this.bufferTimer = null;
    }
    
    // Send any remaining buffered audio
    if (this.audioBuffer.length > 0) {
      this.sendBufferedAudio();
    }
    
    // Disconnect nodes but keep context alive
    if (this.audioRecorderNode && this.source) {
      this.source.disconnect(this.audioRecorderNode);
    }
    
    this.isPaused = true;
  }
  
  async resumeRecording(onData?: (data: string) => void) {
    if (!this.audioContext || !this.source || !this.audioRecorderNode) {
      // If context was closed, start fresh
      throw new Error('Recording context not initialized. Call startRecording first.');
    }
    
    this.onDataCallback = onData || this.onDataCallback;
    this.isPaused = false;
    
    // Reconnect the nodes
    this.source.connect(this.audioRecorderNode);
    
    // Restart buffering timer
    if (!this.bufferTimer) {
      this.bufferTimer = setInterval(() => this.sendBufferedAudio(), 200);
    }
  }

  stopRecording() {
    // Stop buffering timer
    if (this.bufferTimer) {
      clearInterval(this.bufferTimer);
      this.bufferTimer = null;
    }
    
    // Send any remaining buffered audio
    if (this.audioBuffer.length > 0) {
      this.sendBufferedAudio();
    }
    
    if (this.audioRecorderNode) {
      this.audioRecorderNode.disconnect();
      this.audioRecorderNode = null;
    }
    
    if (this.source) {
      this.source.disconnect();
      this.source = null;
    }
    
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
      // Reset initialization flag since we closed the context
      this.isInitialized = false;
    }
    
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    
    this.isPaused = false;
  }

  private sendBufferedAudio() {
    if (this.audioBuffer.length === 0) {
      return;
    }
    
    // Calculate total length
    let totalLength = 0;
    for (const chunk of this.audioBuffer) {
      totalLength += chunk.length;
    }
    
    // Combine all chunks into a single buffer
    const combinedBuffer = new Uint8Array(totalLength);
    let offset = 0;
    for (const chunk of this.audioBuffer) {
      combinedBuffer.set(chunk, offset);
      offset += chunk.length;
    }
    
    // Send the combined audio data
    const base64Data = this.arrayBufferToBase64(combinedBuffer.buffer);
    if (this.onDataCallback) {
      this.onDataCallback(base64Data);
    }
    
    console.log('[AUDIO RECORDER] sent %s bytes', combinedBuffer.byteLength);
    
    // Clear the buffer
    this.audioBuffer = [];
  }

  private convertFloat32ToPCM(inputData: Float32Array): ArrayBuffer {
    // Create an Int16Array of the same length
    const pcm16 = new Int16Array(inputData.length);
    for (let i = 0; i < inputData.length; i++) {
      // Multiply by 0x7fff (32767) to scale the float value to 16-bit PCM range
      pcm16[i] = inputData[i] * 0x7fff;
    }
    // Return the underlying ArrayBuffer
    return pcm16.buffer;
  }

  private arrayBufferToBase64(buffer: ArrayBuffer): string {
    let binary = "";
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
}