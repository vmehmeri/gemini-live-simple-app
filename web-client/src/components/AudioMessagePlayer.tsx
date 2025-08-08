'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Box,
  IconButton,
  Typography,
  LinearProgress,
  useTheme,
} from '@mui/material';
import {
  PlayArrow as PlayIcon,
  Pause as PauseIcon,
  VolumeUp as VolumeIcon,
} from '@mui/icons-material';
import { AudioPlayer } from '@/lib/audio-player';

interface AudioMessagePlayerProps {
  audioData: ArrayBuffer;
  duration?: number;
  variant?: 'user' | 'assistant';
  sampleRate?: number;
}

// Helper function to estimate duration from PCM data
function estimateAudioDuration(audioData: ArrayBuffer, sampleRate: number = 16000): number {
  // Assuming 16-bit PCM
  const bytesPerSample = 2;
  const samples = audioData.byteLength / bytesPerSample;
  const duration = samples / sampleRate;
  console.log('🕒 Duration calculation:', {
    audioDataSize: audioData.byteLength,
    samples,
    sampleRate,
    bytesPerSample,
    estimatedDuration: duration
  });
  return duration;
}

// Helper function to convert ArrayBuffer to base64
function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function AudioMessagePlayer({ 
  audioData, 
  duration = 0, 
  variant = 'assistant',
  sampleRate = 16000 
}: AudioMessagePlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(duration || estimateAudioDuration(audioData, sampleRate));
  
  console.log('🎵 AudioMessagePlayer created:', {
    audioDataSize: audioData.byteLength,
    providedDuration: duration,
    estimatedDuration: estimateAudioDuration(audioData, sampleRate),
    totalDuration,
    variant,
    sampleRate
  });
  const audioPlayerRef = useRef<AudioPlayer | null>(null);
  const progressIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const theme = useTheme();

  useEffect(() => {
    // Set duration if not provided
    if (!duration) {
      const estimatedDuration = estimateAudioDuration(audioData, sampleRate);
      setTotalDuration(estimatedDuration);
    }
    
    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current);
      }
      audioPlayerRef.current?.stop();
      audioPlayerRef.current?.disconnect();
    };
  }, [audioData, duration, sampleRate]);

  const handlePlayPause = async () => {
    console.log('🎵 Play/Pause clicked. Current state:', { isPlaying, totalDuration, sampleRate });
    
    try {
      if (isPlaying) {
        // Stop playback
        if (audioPlayerRef.current) {
          audioPlayerRef.current.stop();
          audioPlayerRef.current.disconnect();
          audioPlayerRef.current = null;
        }
        setIsPlaying(false);
        setCurrentTime(0);
        if (progressIntervalRef.current) {
          clearInterval(progressIntervalRef.current);
          progressIntervalRef.current = null;
        }
      } else {
        // Create a new AudioPlayer with the correct sample rate
        const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ 
          sampleRate: sampleRate 
        });
        
        // Resume if suspended
        if (audioContext.state === 'suspended') {
          await audioContext.resume();
        }
        
        // Convert PCM data to AudioBuffer
        const int16Array = new Int16Array(audioData);
        const float32Array = new Float32Array(int16Array.length);
        
        // Convert 16-bit PCM to float32
        for (let i = 0; i < int16Array.length; i++) {
          float32Array[i] = int16Array[i] / 32768.0;
        }
        
        // Create AudioBuffer
        const audioBuffer = audioContext.createBuffer(1, float32Array.length, sampleRate);
        audioBuffer.copyToChannel(float32Array, 0);
        
        // Create and start source
        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContext.destination);
        
        // Handle end of playback
        source.onended = () => {
          setIsPlaying(false);
          setCurrentTime(0);
          if (progressIntervalRef.current) {
            clearInterval(progressIntervalRef.current);
            progressIntervalRef.current = null;
          }
          audioContext.close();
        };
        
        source.start(0);
        setIsPlaying(true);
        
        // Start progress tracking
        const startTime = Date.now();
        progressIntervalRef.current = setInterval(() => {
          const elapsed = (Date.now() - startTime) / 1000;
          setCurrentTime(elapsed);
          
          // Auto-stop when duration is reached
          if (totalDuration > 0 && elapsed >= totalDuration) {
            source.stop();
            setIsPlaying(false);
            setCurrentTime(0);
            if (progressIntervalRef.current) {
              clearInterval(progressIntervalRef.current);
              progressIntervalRef.current = null;
            }
            audioContext.close();
          }
        }, 100);
        
        // Store the context so we can stop it later
        (source as any)._audioContext = audioContext;
        (source as any)._source = source;
        audioPlayerRef.current = {
          stop: () => source.stop(),
          disconnect: () => audioContext.close(),
          resume: async () => {},
          playPCM: async () => {},
        } as any;
      }
    } catch (error) {
      console.error('Error playing audio:', error);
      setIsPlaying(false);
    }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const progress = totalDuration > 0 ? Math.min((currentTime / totalDuration) * 100, 100) : 0;
  const showDeterminate = totalDuration > 0;
  const iconColor = variant === 'user' ? 'primary.contrastText' : 'primary.main';
  const progressColor = variant === 'user' ? 'primary.dark' : 'primary.main';

  return (
    <Box 
      sx={{ 
        display: 'flex', 
        alignItems: 'center', 
        gap: { xs: 0.5, sm: 1 }, 
        minWidth: { xs: 160, sm: 200 },
        maxWidth: { xs: 250, sm: 300 },
        width: '100%'
      }}
    >
      <IconButton
        onClick={() => {
          console.log('🔘 Play button clicked!');
          handlePlayPause();
        }}
        size="small"
        sx={{ 
          color: iconColor,
          '&:hover': {
            backgroundColor: variant === 'user' 
              ? 'rgba(255, 255, 255, 0.1)' 
              : 'rgba(25, 118, 210, 0.1)',
          },
        }}
      >
        {isPlaying ? <PauseIcon /> : <PlayIcon />}
      </IconButton>

      <Box sx={{ flex: 1 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
          <VolumeIcon 
            sx={{ 
              fontSize: 16, 
              color: iconColor,
              opacity: 0.7 
            }} 
          />
          <Typography 
            variant="caption" 
            sx={{ 
              color: iconColor,
              opacity: 0.8,
              fontSize: '0.75rem'
            }}
          >
            {formatTime(currentTime)}
            {totalDuration > 0 && ` / ${formatTime(totalDuration)}`}
          </Typography>
        </Box>
        
        <LinearProgress
          variant={showDeterminate ? "determinate" : "indeterminate"}
          value={showDeterminate ? progress : undefined}
          sx={{
            height: 4,
            borderRadius: 2,
            backgroundColor: variant === 'user' 
              ? 'rgba(255, 255, 255, 0.2)' 
              : 'rgba(0, 0, 0, 0.1)',
            '& .MuiLinearProgress-bar': {
              backgroundColor: progressColor,
              borderRadius: 2,
            },
          }}
        />
      </Box>
    </Box>
  );
}