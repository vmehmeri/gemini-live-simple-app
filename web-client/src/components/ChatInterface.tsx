'use client';

import { useState, useRef, useEffect } from 'react';
import {
  AppBar,
  Toolbar,
  Typography,
  Container,
  Paper,
  Box,
  TextField,
  IconButton,
  Button,
  Card,
  CardContent,
  Chip,
  Avatar,
  Fab,
  Drawer,
  Divider,
} from '@mui/material';
import {
  Send as SendIcon,
  Mic as MicIcon,
  MicOff as MicOffIcon,
  VolumeUp as VolumeUpIcon,
  Wifi as WifiIcon,
  WifiOff as WifiOffIcon,
  Settings as SettingsIcon,
  Assistant as AssistantIcon,
  Person as PersonIcon,
  LightMode as LightModeIcon,
  DarkMode as DarkModeIcon,
} from '@mui/icons-material';
import { SpeakingAnimation } from './SpeakingAnimation';
import { MicrophoneSelect } from './MicrophoneSelect';
import { KnowledgeUpload } from './KnowledgeUpload';
import { GoogleSearchResults, SearchResult } from './GoogleSearchResults';
import { AudioMessagePlayer } from './AudioMessagePlayer';
import { useWebSocket } from '@/hooks/useWebSocket';
import { AudioPlayer } from '@/lib/audio-player';
import { AudioRecorder } from '@/lib/audio-recorder';
import { useThemeMode } from '@/contexts/ThemeContext';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  searchResults?: {
    query?: string;
    results: SearchResult[];
  };
  audioData?: ArrayBuffer;
  isAudioMessage?: boolean;
}

export function ChatInterface() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [selectedMicrophone, setSelectedMicrophone] = useState('');
  const [currentAssistantMessage, setCurrentAssistantMessage] = useState('');
  const [currentSearchResults, setCurrentSearchResults] = useState<{query?: string; results: SearchResult[]} | null>(null);
  const currentRecordingIdRef = useRef<string | null>(null);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const audioPlayerRef = useRef<AudioPlayer | null>(null);
  const audioRecorderRef = useRef<AudioRecorder | null>(null);
  const currentAssistantAudioRef = useRef<ArrayBuffer | null>(null);
  const userRecordingBufferRef = useRef<ArrayBuffer[]>([]);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastAudioTimeRef = useRef<number>(Date.now());
  const isRecordingRef = useRef<boolean>(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { mode, toggleMode } = useThemeMode();

  // Generate a numeric session ID (similar to the working JS client)
  const userId = Math.floor(Math.random() * 1000000).toString();

  const { status, sendMessage, connect, disconnect } = useWebSocket({
    userId,
    isAudio: true,
    onMessage: async (message) => {
      if (message.mime_type === 'audio/pcm' && message.data) {
        // Store audio data for message player
        try {
          console.log('Received audio data, length:', message.data.length);
          // Convert base64 to ArrayBuffer
          const binaryString = atob(message.data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const audioBuffer = bytes.buffer;
          console.log('Converted to buffer, size:', audioBuffer.byteLength);
          
          // Update the ref with accumulated audio
          if (currentAssistantAudioRef.current) {
            // Concatenate audio buffers
            const prev = currentAssistantAudioRef.current;
            const combined = new Uint8Array(prev.byteLength + audioBuffer.byteLength);
            combined.set(new Uint8Array(prev), 0);
            combined.set(new Uint8Array(audioBuffer), prev.byteLength);
            console.log('Concatenated audio, new total size:', combined.buffer.byteLength);
            currentAssistantAudioRef.current = combined.buffer;
          } else {
            console.log('First audio buffer, size:', audioBuffer.byteLength);
            currentAssistantAudioRef.current = audioBuffer;
          }
          
          // Also play audio in real-time
          await audioPlayerRef.current?.playPCM(message.data);
          setIsSpeaking(true);
        } catch (error) {
          console.error('Failed to handle audio:', error);
        }
      } else if (message.mime_type === 'text/plain' && message.data) {
        // Update current assistant message
        setCurrentAssistantMessage(prev => prev + message.data);
      } else if (message.mime_type === 'application/search-results' && message.data) {
        // Handle Google Search results
        try {
          const searchData = typeof message.data === 'string' ? JSON.parse(message.data) : message.data;
          if (searchData.results && Array.isArray(searchData.results)) {
            setCurrentSearchResults({
              query: searchData.query,
              results: searchData.results
            });
          }
        } catch (error) {
          console.error('Failed to parse search results:', error);
        }
      }

      if (message.turn_complete || message.interrupted) {
        // Handle interruption
        if (message.interrupted) {
          audioPlayerRef.current?.stop();
        }
        
        const audioData = currentAssistantAudioRef.current;
        console.log('Turn complete/interrupted. Audio buffer size:', audioData?.byteLength);
        
        // Finalize the assistant message
        if (currentAssistantMessage || currentSearchResults || audioData) {
          const newMessage: Message = {
            id: Math.random().toString(36).substring(2, 11),
            role: 'assistant',
            content: currentAssistantMessage || '',
            timestamp: new Date(),
            searchResults: currentSearchResults || undefined,
            audioData: audioData || undefined,
            isAudioMessage: !!audioData && !currentAssistantMessage,
          };
          console.log('Creating assistant message with audio:', !!newMessage.audioData, 'size:', newMessage.audioData?.byteLength);
          setMessages(prev => [...prev, newMessage]);
          setCurrentAssistantMessage('');
          setCurrentSearchResults(null);
          currentAssistantAudioRef.current = null; // Reset the ref for next message
        }
        setIsSpeaking(false);
      }
    },
  });

  useEffect(() => {
    audioPlayerRef.current = new AudioPlayer();
    audioRecorderRef.current = new AudioRecorder();
    
    // Initialize the audio player to load the worklet
    audioPlayerRef.current.initialize().catch(error => {
      console.error('Failed to initialize audio player:', error);
    });

    return () => {
      audioPlayerRef.current?.stop();
      audioPlayerRef.current?.disconnect();
      audioRecorderRef.current?.stopRecording();
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, currentAssistantMessage, currentSearchResults]);

  const handleDisconnect = () => {
    // Stop recording if active
    if (isRecording) {
      audioRecorderRef.current?.stopRecording();
      setIsRecording(false);
    }
    
    // Clear any pending timeouts
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    
    // Clear recording state
    userRecordingBufferRef.current = [];
    currentRecordingIdRef.current = null;
    isRecordingRef.current = false;
    
    // Disconnect WebSocket
    disconnect();
  };

  const handleSendText = () => {
    if (!inputText.trim() || status !== 'connected') return;

    const newMessage: Message = {
      id: Math.random().toString(36).substring(2, 11),
      role: 'user',
      content: inputText,
      timestamp: new Date(),
    };

    setMessages([...messages, newMessage]);
    sendMessage({
      mime_type: 'text/plain',
      data: inputText,
    });
    setInputText('');
  };

  // Helper function to detect voice activity in audio buffer
  const detectVoiceActivity = (buffer: ArrayBuffer, threshold: number = 500): boolean => {
    const int16Array = new Int16Array(buffer);
    let maxAmplitude = 0;
    for (let i = 0; i < int16Array.length; i++) {
      const amplitude = Math.abs(int16Array[i]);
      if (amplitude > maxAmplitude) maxAmplitude = amplitude;
    }
    return maxAmplitude > threshold;
  };

  // Helper function to find the first sample with voice activity
  const findVoiceStart = (buffer: ArrayBuffer, threshold: number = 500, windowSize: number = 160): number => {
    const int16Array = new Int16Array(buffer);
    
    // Use a sliding window to find sustained voice activity
    // Look for at least 2 consecutive windows with voice activity to avoid false positives
    let consecutiveActive = 0;
    const requiredConsecutive = 2;
    
    for (let i = 0; i < int16Array.length - windowSize; i += windowSize / 2) {
      let windowMax = 0;
      for (let j = i; j < i + windowSize && j < int16Array.length; j++) {
        const amplitude = Math.abs(int16Array[j]);
        if (amplitude > windowMax) windowMax = amplitude;
      }
      
      if (windowMax > threshold) {
        consecutiveActive++;
        if (consecutiveActive >= requiredConsecutive) {
          // Return the start of the first active window
          const startIndex = i - ((consecutiveActive - 1) * (windowSize / 2));
          console.log(`Voice start detected at sample ${startIndex} (${startIndex * 2} bytes)`);
          return Math.max(0, startIndex);
        }
      } else {
        consecutiveActive = 0;
      }
    }
    
    return -1;
  };

  // Helper function to trim silence from the beginning of audio buffers
  const trimLeadingSilence = (buffers: ArrayBuffer[]): ArrayBuffer[] => {
    console.log('Trimming silence from', buffers.length, 'buffers');
    
    if (buffers.length === 0) {
      return [];
    }
    
    // Find the first buffer with voice activity
    let firstVoiceBufferIndex = -1;
    let firstVoiceSampleIndex = -1;
    
    for (let i = 0; i < buffers.length; i++) {
      const voiceStart = findVoiceStart(buffers[i]);
      if (voiceStart !== -1) {
        firstVoiceBufferIndex = i;
        firstVoiceSampleIndex = voiceStart;
        console.log(`Voice detected in buffer ${i} at sample ${voiceStart}`);
        break;
      }
    }
    
    // If no voice detected, return empty array
    if (firstVoiceBufferIndex === -1) {
      console.log('No voice detected in any buffer');
      return [];
    }
    
    // If voice starts in the middle of a buffer, trim that buffer
    const trimmedBuffers: ArrayBuffer[] = [];
    if (firstVoiceSampleIndex > 0) {
      const firstBuffer = buffers[firstVoiceBufferIndex];
      const int16Array = new Int16Array(firstBuffer);
      const trimmedArray = int16Array.slice(firstVoiceSampleIndex);
      // Create a new ArrayBuffer from the trimmed array
      const trimmedBuffer = new ArrayBuffer(trimmedArray.length * 2);
      new Int16Array(trimmedBuffer).set(trimmedArray);
      trimmedBuffers.push(trimmedBuffer);
      console.log(`Trimmed first buffer from ${int16Array.length} to ${trimmedArray.length} samples`);
    } else {
      trimmedBuffers.push(buffers[firstVoiceBufferIndex]);
    }
    
    // Add remaining buffers
    for (let i = firstVoiceBufferIndex + 1; i < buffers.length; i++) {
      trimmedBuffers.push(buffers[i]);
    }
    
    console.log(`Trimmed ${firstVoiceBufferIndex} full buffers and ${firstVoiceSampleIndex} samples, kept ${trimmedBuffers.length} buffers`);
    return trimmedBuffers;
  };

  const stopRecordingAndSave = async (isManualStop: boolean = false) => {
    console.log('stopRecordingAndSave called. isRecording:', isRecordingRef.current, 'isManualStop:', isManualStop);
    if (!isRecordingRef.current) {
      console.log('Not recording, returning early');
      return;
    }
    
    console.log('Proceeding to stop recording. Buffer count:', userRecordingBufferRef.current.length);
    isRecordingRef.current = false;
    
    // Only update UI state if this was an auto-stop (keep mic button active for manual stops)
    if (!isManualStop) {
      // For auto-stop, we want to keep the mic active visually but stop recording
      // Don't change setIsRecording here - handle it after saving
    } else {
      setIsRecording(false);
    }
    
    // Clear silence timeout
    if (silenceTimeoutRef.current) {
      clearTimeout(silenceTimeoutRef.current);
      silenceTimeoutRef.current = null;
    }
    
    // Stop recording completely (not just pause)
    audioRecorderRef.current?.stopRecording();
    
    // Wait a bit for final audio chunks to arrive
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Remove the user speaking message if it exists
    const recordingId = currentRecordingIdRef.current;
    if (recordingId) {
      setMessages(prev => prev.filter(m => m.id !== recordingId));
    }
    
    // Clear buffers and state
    userRecordingBufferRef.current = [];
    currentRecordingIdRef.current = null;
    
    // For auto-stop, immediately resume recording to keep mic active
    if (!isManualStop) {
      console.log('Auto-stop detected, resuming recording to keep mic active');
      // Don't change the UI state - keep showing as recording
      // Just resume the actual recording
      setTimeout(async () => {
        await resumeRecordingInternal();
      }, 100);
    }
  };
  
  const startRecordingInternal = async (createMessage: boolean = false) => {
    try {
      // Stop any existing recording first
      if (audioRecorderRef.current) {
        audioRecorderRef.current.stopRecording();
      }
      
      // Clear recording buffer and reset state
      userRecordingBufferRef.current = [];
      currentRecordingIdRef.current = null;
      lastAudioTimeRef.current = Date.now();
      
      // Clear any existing silence timeout
      if (silenceTimeoutRef.current) {
        clearTimeout(silenceTimeoutRef.current);
        silenceTimeoutRef.current = null;
      }
      
      // Ensure audio player is initialized before starting recording
      await audioPlayerRef.current?.resume();
      
      await audioRecorderRef.current?.startRecording(
        selectedMicrophone,
        (data) => {
          console.log('User audio chunk received, size:', data.length);
          // Store audio data for later
          const binaryString = atob(data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          
          // Check if there's actual audio (not just silence)
          // Simple voice activity detection - check if any samples are above a threshold
          const int16Array = new Int16Array(bytes.buffer);
          let maxAmplitude = 0;
          for (let i = 0; i < int16Array.length; i++) {
            const amplitude = Math.abs(int16Array[i]);
            if (amplitude > maxAmplitude) maxAmplitude = amplitude;
          }
          
          const SILENCE_THRESHOLD = 500; // Adjust this threshold as needed
          const SILENCE_DURATION_MS = 2000; // Stop after 2 seconds of silence
          
          console.log('Audio amplitude:', maxAmplitude, 'Threshold:', SILENCE_THRESHOLD, 'Is Speaking:', maxAmplitude > SILENCE_THRESHOLD);
          
          if (maxAmplitude > SILENCE_THRESHOLD) {
            // Voice detected
            lastAudioTimeRef.current = Date.now();
            
            // If we don't have a message yet but detected voice, create one
            if (!currentRecordingIdRef.current && userRecordingBufferRef.current.length > 0) {
              const messageId = Math.random().toString(36).substring(2, 11);
              currentRecordingIdRef.current = messageId;
              const newMessage: Message = {
                id: messageId,
                role: 'user',
                content: '',
                timestamp: new Date(),
                isAudioMessage: true,
              };
              console.log('Voice detected, creating message with id:', messageId);
              setMessages(prev => [...prev, newMessage]);
            }
            
            // Clear existing timeout
            if (silenceTimeoutRef.current) {
              clearTimeout(silenceTimeoutRef.current);
            }
            
            // Set new timeout for silence detection
            silenceTimeoutRef.current = setTimeout(() => {
              console.log('Silence detected, auto-stopping recording');
              stopRecordingAndSave(false);
            }, SILENCE_DURATION_MS);
          }
          
          // Always store the buffer for the audio player
          console.log('Converted to buffer, size:', bytes.buffer.byteLength);
          console.log('Previous buffer count:', userRecordingBufferRef.current.length);
          userRecordingBufferRef.current.push(bytes.buffer);
          console.log('New buffer count:', userRecordingBufferRef.current.length);
          
          // Always send to server (original behavior)
          sendMessage({
            mime_type: 'audio/pcm',
            data,
          });
        }
      );
      
      isRecordingRef.current = true;
      
      // Don't set any initial timeout - wait for actual speech
      console.log('Recording started, waiting for speech...');
    } catch (error) {
      console.error('Failed to start recording:', error);
      // Show user-friendly error message
      alert('Failed to start recording. Please check microphone permissions.');
    }
  };
  
  const resumeRecordingInternal = async () => {
    try {
      // Clear recording buffer for new utterance
      userRecordingBufferRef.current = [];
      
      // Resume with the same callback
      await audioRecorderRef.current?.resumeRecording(
        (data) => {
          console.log('User audio chunk received (resumed), size:', data.length);
          // Store audio data for later
          const binaryString = atob(data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          
          // Check if there's actual audio (not just silence)
          const int16Array = new Int16Array(bytes.buffer);
          let maxAmplitude = 0;
          for (let i = 0; i < int16Array.length; i++) {
            const amplitude = Math.abs(int16Array[i]);
            if (amplitude > maxAmplitude) maxAmplitude = amplitude;
          }
          
          const SILENCE_THRESHOLD = 500;
          const SILENCE_DURATION_MS = 2000;
          
          console.log('Audio amplitude (resumed):', maxAmplitude, 'Threshold:', SILENCE_THRESHOLD);
          
          if (maxAmplitude > SILENCE_THRESHOLD) {
            // Voice detected
            lastAudioTimeRef.current = Date.now();
            
            // If we don't have a message yet but detected voice, create one
            if (!currentRecordingIdRef.current && userRecordingBufferRef.current.length > 0) {
              const messageId = Math.random().toString(36).substring(2, 11);
              currentRecordingIdRef.current = messageId;
              const newMessage: Message = {
                id: messageId,
                role: 'user',
                content: '',
                timestamp: new Date(),
                isAudioMessage: true,
              };
              console.log('Voice detected (resumed), creating message with id:', messageId);
              setMessages(prev => [...prev, newMessage]);
            }
            
            // Clear existing timeout
            if (silenceTimeoutRef.current) {
              clearTimeout(silenceTimeoutRef.current);
            }
            
            // Set new timeout for silence detection
            silenceTimeoutRef.current = setTimeout(() => {
              console.log('Silence detected (resumed), auto-stopping recording');
              stopRecordingAndSave(false);
            }, SILENCE_DURATION_MS);
          }
          
          userRecordingBufferRef.current.push(bytes.buffer);
          
          // Send to server
          sendMessage({
            mime_type: 'audio/pcm',
            data,
          });
        }
      );
      
      isRecordingRef.current = true;
      console.log('Recording resumed, waiting for speech...');
    } catch (error) {
      console.error('Failed to resume recording:', error);
      // If resume fails, try starting fresh
      console.log('Resume failed, starting fresh recording');
      await startRecordingInternal(false);
    }
  };

  const startRecording = async () => {
    setIsRecording(true);
    await startRecordingInternal(false); // Don't create message until voice is detected
  };

  const toggleRecording = async () => {
    if (isRecording) {
      await stopRecordingAndSave(true); // true = manual stop
    } else {
      await startRecording();
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      {/* Material Design AppBar */}
      <AppBar position="static" elevation={1}>
        <Toolbar sx={{ px: { xs: 1, sm: 2 } }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 2 }, flexGrow: 1, minWidth: 0 }}>
            <Typography 
              variant="h6" 
              component="h1" 
              sx={{ 
                fontWeight: 400,
                fontSize: { xs: '1rem', sm: '1.25rem' },
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis'
              }}
            >
              Gemini Voice Chat
            </Typography>
            <Chip 
              icon={status === 'connected' ? <WifiIcon /> : <WifiOffIcon />}
              label={status === 'connected' ? 'Connected' : status === 'connecting' ? 'Connecting...' : 'Disconnected'}
              color={status === 'connected' ? 'success' : status === 'connecting' ? 'warning' : 'error'}
              size="small"
              variant="outlined"
              sx={{ display: { xs: 'none', sm: 'flex' } }}
            />
          </Box>
          
          <Button
            onClick={status === 'connected' ? handleDisconnect : connect}
            color={status === 'connected' ? 'error' : 'primary'}
            variant="outlined"
            disabled={status === 'connecting'}
            startIcon={status === 'connected' ? <WifiOffIcon /> : <WifiIcon />}
            sx={{ 
              mr: 1,
              display: { xs: 'none', sm: 'inline-flex' }
            }}
          >
            {status === 'connected' ? 'Disconnect' : (status === 'connecting' ? 'Connecting...' : 'Connect')}
          </Button>
          
          <IconButton
            onClick={status === 'connected' ? handleDisconnect : connect}
            color={status === 'connected' ? 'error' : 'primary'}
            disabled={status === 'connecting'}
            sx={{ 
              display: { xs: 'flex', sm: 'none' }
            }}
          >
            {status === 'connected' ? <WifiOffIcon /> : <WifiIcon />}
          </IconButton>
          
          <IconButton
            color="inherit"
            onClick={toggleMode}
            sx={{ mr: 1 }}
            title={`Switch to ${mode === 'light' ? 'dark' : 'light'} mode`}
          >
            {mode === 'light' ? <DarkModeIcon /> : <LightModeIcon />}
          </IconButton>
          
          <IconButton
            color="inherit"
            onClick={() => setSidebarOpen(true)}
          >
            <SettingsIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      {/* Main Chat Container */}
      <Container 
        maxWidth="lg" 
        sx={{ 
          flexGrow: 1, 
          display: 'flex', 
          flexDirection: 'column', 
          py: { xs: 1, sm: 2 },
          px: { xs: 1, sm: 2 }
        }}
      >
        {/* Chat Messages Area */}
        <Paper 
          elevation={2} 
          sx={{ 
            flexGrow: 1, 
            display: 'flex', 
            flexDirection: 'column', 
            mb: { xs: 1, sm: 2 },
            overflow: 'hidden'
          }}
        >
          <Box sx={{ flexGrow: 1, p: { xs: 1, sm: 2 }, overflowY: 'auto' }}>
            {messages.length === 0 && !currentAssistantMessage && (
              <Box sx={{ 
                display: 'flex', 
                flexDirection: 'column', 
                alignItems: 'center', 
                justifyContent: 'center',
                height: '100%',
                color: 'text.secondary'
              }}>
                <VolumeUpIcon sx={{ fontSize: 64, mb: 2, opacity: 0.5 }} />
                <Typography variant="h6" align="center">
                  Start a conversation
                </Typography>
                <Typography variant="body2" align="center">
                  Type a message or speak using the microphone
                </Typography>
              </Box>
            )}
            
            {messages.map((message) => {
              console.log('Rendering message:', message.id, 'has audio:', !!message.audioData, 'audio size:', message.audioData?.byteLength);
              return (
              <Box
                key={message.id}
                sx={{
                  display: 'flex',
                  justifyContent: message.role === 'user' ? 'flex-end' : 'flex-start',
                  mb: 2
                }}
              >
                <Card 
                  elevation={1}
                  sx={{
                    maxWidth: { xs: '85%', sm: '70%' },
                    bgcolor: message.role === 'user' ? 'primary.main' : 'grey.100',
                    color: message.role === 'user' ? 'primary.contrastText' : 'text.primary'
                  }}
                >
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                      <Avatar 
                        sx={{ 
                          width: 32, 
                          height: 32,
                          bgcolor: message.role === 'user' ? 'primary.dark' : 'secondary.main'
                        }}
                      >
                        {message.role === 'user' ? <PersonIcon /> : <AssistantIcon />}
                      </Avatar>
                      <Box sx={{ flex: 1 }}>
                        {message.role === 'user' && message.isAudioMessage ? (
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            <SpeakingAnimation isActive={true} variant="user" />
                          </Box>
                        ) : message.role === 'assistant' && message.audioData ? (
                          <Box sx={{ mb: message.content ? 1 : 0 }}>
                            <AudioMessagePlayer 
                              audioData={message.audioData}
                              variant={message.role}
                              sampleRate={24000}
                            />
                          </Box>
                        ) : null}
                        {message.content && (
                          <Typography variant="body2">
                            {message.content}
                          </Typography>
                        )}
                        {message.searchResults && (
                          <GoogleSearchResults
                            query={message.searchResults.query}
                            results={message.searchResults.results}
                          />
                        )}
                        <Typography variant="caption" sx={{ opacity: 0.7, display: 'block', mt: 0.5 }}>
                          {message.timestamp.toLocaleTimeString()}
                        </Typography>
                      </Box>
                    </Box>
                  </CardContent>
                </Card>
              </Box>
            )})}
            
            {(currentAssistantMessage || currentSearchResults) && (
              <Box sx={{ display: 'flex', justifyContent: 'flex-start', mb: 2 }}>
                <Card elevation={1} sx={{ maxWidth: { xs: '85%', sm: '70%' }, bgcolor: 'grey.100' }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                      <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main' }}>
                        <AssistantIcon />
                      </Avatar>
                      <Box sx={{ flex: 1 }}>
                        {currentAssistantMessage && (
                          <Typography variant="body2">
                            {currentAssistantMessage}
                          </Typography>
                        )}
                        {currentSearchResults && (
                          <GoogleSearchResults
                            query={currentSearchResults.query}
                            results={currentSearchResults.results}
                          />
                        )}
                      </Box>
                    </Box>
                  </CardContent>
                </Card>
              </Box>
            )}
            
            {isSpeaking && (
              <Box sx={{ display: 'flex', justifyContent: 'flex-start', mb: 2 }}>
                <Card elevation={1} sx={{ bgcolor: 'grey.100' }}>
                  <CardContent sx={{ p: 2, '&:last-child': { pb: 2 } }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Avatar sx={{ width: 32, height: 32, bgcolor: 'secondary.main' }}>
                        <AssistantIcon />
                      </Avatar>
                      <SpeakingAnimation isActive={true} variant="assistant" />
                    </Box>
                  </CardContent>
                </Card>
              </Box>
            )}
            
            <div ref={messagesEndRef} />
          </Box>
        </Paper>

        {/* Input Area */}
        <Paper elevation={1} sx={{ p: { xs: 1, sm: 2 } }}>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
            <TextField
              fullWidth
              variant="outlined"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && handleSendText()}
              placeholder="Type a message..."
              disabled={status !== 'connected'}
              multiline
              maxRows={4}
              size="small"
              sx={{ fontSize: { xs: '14px', sm: '16px' } }}
            />
            
            <IconButton
              onClick={handleSendText}
              disabled={!inputText.trim() || status !== 'connected'}
              color="primary"
              sx={{ 
                p: { xs: 0.5, sm: 1 },
                display: { xs: inputText.trim() ? 'flex' : 'none', sm: 'flex' }
              }}
            >
              <SendIcon />
            </IconButton>
            
            <Fab
              size="small"
              onClick={toggleRecording}
              disabled={status !== 'connected'}
              color={isRecording ? 'error' : 'primary'}
              sx={{ 
                ml: { xs: 0, sm: 1 },
                width: { xs: 40, sm: 40 },
                height: { xs: 40, sm: 40 }
              }}
            >
              {isRecording ? <MicOffIcon /> : <MicIcon />}
            </Fab>
          </Box>
        </Paper>
      </Container>

      {/* Settings Drawer */}
      <Drawer
        anchor="right"
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      >
        <Box sx={{ 
          width: { xs: '80vw', sm: 350 }, 
          maxWidth: 350,
          p: 2 
        }}>
          <Typography variant="h6" gutterBottom>
            Settings
          </Typography>
          <Divider sx={{ mb: 2 }} />
          
          <Box sx={{ mb: 3 }}>
            <Typography variant="subtitle2" gutterBottom>
              Microphone Settings
            </Typography>
            <MicrophoneSelect
              value={selectedMicrophone}
              onChange={setSelectedMicrophone}
            />
          </Box>
          
          <Box>
            <Typography variant="subtitle2" gutterBottom>
              Knowledge Upload
            </Typography>
            <KnowledgeUpload />
          </Box>
        </Box>
      </Drawer>
    </Box>
  );
}