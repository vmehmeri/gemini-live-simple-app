'use client';

import { useEffect, useState } from 'react';
import {
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  SelectChangeEvent,
  Box,
} from '@mui/material';
import { Mic as MicIcon } from '@mui/icons-material';

interface MicrophoneSelectProps {
  value: string;
  onChange: (deviceId: string) => void;
}

export function MicrophoneSelect({ value, onChange }: MicrophoneSelectProps) {
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    async function loadMicrophones() {
      try {
        // Request permission first
        await navigator.mediaDevices.getUserMedia({ audio: true });
        
        const devices = await navigator.mediaDevices.enumerateDevices();
        const mics = devices.filter(device => device.kind === 'audioinput');
        setMicrophones(mics);
        
        // Set default if none selected
        if (!value && mics.length > 0) {
          onChange(mics[0].deviceId);
        }
      } catch (error) {
        console.error('Failed to get microphones:', error);
      }
    }

    loadMicrophones();

    // Listen for device changes
    navigator.mediaDevices.addEventListener('devicechange', loadMicrophones);
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', loadMicrophones);
    };
  }, [value, onChange]);

  const handleChange = (event: SelectChangeEvent) => {
    onChange(event.target.value);
  };

  return (
    <FormControl fullWidth size="small" variant="outlined">
      <InputLabel id="microphone-select-label">
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <MicIcon sx={{ fontSize: 18 }} />
          Microphone
        </Box>
      </InputLabel>
      <Select
        labelId="microphone-select-label"
        value={value}
        onChange={handleChange}
        label="Microphone"
      >
        {microphones.map((mic) => (
          <MenuItem key={mic.deviceId} value={mic.deviceId}>
            {mic.label || `Microphone ${mic.deviceId.slice(0, 8)}...`}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}