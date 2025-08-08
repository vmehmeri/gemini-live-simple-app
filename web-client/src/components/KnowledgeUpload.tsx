'use client';

import { useState } from 'react';
import {
  Box,
  Button,
  TextField,
  Typography,
  Chip,
  IconButton,
  Paper,
  Stack,
} from '@mui/material';
import {
  Upload as UploadIcon,
  Link as LinkIcon,
  Close as CloseIcon,
  Description as FileTextIcon,
  Language as GlobeIcon,
} from '@mui/icons-material';

interface KnowledgeItem {
  id: string;
  type: 'file' | 'url';
  name: string;
  url?: string;
}

export function KnowledgeUpload() {
  const [items, setItems] = useState<KnowledgeItem[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    const newItems: KnowledgeItem[] = files.map(file => ({
      id: Math.random().toString(36).substr(2, 9),
      type: 'file',
      name: file.name,
    }));
    setItems([...items, ...newItems]);
  };

  const handleAddUrl = () => {
    if (urlInput.trim()) {
      try {
        const newItem: KnowledgeItem = {
          id: Math.random().toString(36).substr(2, 9),
          type: 'url',
          name: new URL(urlInput).hostname,
          url: urlInput,
        };
        setItems([...items, newItem]);
        setUrlInput('');
        setShowUrlInput(false);
      } catch (error) {
        console.error('Invalid URL:', error);
      }
    }
  };

  const removeItem = (id: string) => {
    setItems(items.filter(item => item.id !== id));
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <Typography variant="subtitle2" color="text.secondary">
          Knowledge Base
        </Typography>
        <Typography variant="caption" color="text.disabled">
          (Coming soon)
        </Typography>
      </Box>

      <Stack direction="row" spacing={1}>
        <Button
          variant="outlined"
          size="small"
          startIcon={<UploadIcon />}
          disabled
          sx={{ position: 'relative' }}
        >
          Upload File
          <input
            type="file"
            multiple
            onChange={handleFileUpload}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              opacity: 0,
              cursor: 'pointer',
            }}
            disabled
          />
        </Button>

        <Button
          variant="outlined"
          size="small"
          startIcon={<LinkIcon />}
          onClick={() => setShowUrlInput(!showUrlInput)}
          disabled
        >
          Add URL
        </Button>
      </Stack>

      {showUrlInput && (
        <Stack direction="row" spacing={1}>
          <TextField
            fullWidth
            size="small"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com"
            onKeyDown={(e) => e.key === 'Enter' && handleAddUrl()}
            variant="outlined"
          />
          <Button size="small" onClick={handleAddUrl} variant="contained">
            Add
          </Button>
          <Button
            size="small"
            variant="text"
            onClick={() => {
              setShowUrlInput(false);
              setUrlInput('');
            }}
          >
            Cancel
          </Button>
        </Stack>
      )}

      {items.length > 0 && (
        <Paper
          variant="outlined"
          sx={{
            maxHeight: 128,
            overflowY: 'auto',
            p: 1,
            bgcolor: 'background.default',
          }}
        >
          <Stack spacing={1}>
            {items.map(item => (
              <Chip
                key={item.id}
                icon={item.type === 'file' ? <FileTextIcon /> : <GlobeIcon />}
                label={item.name}
                onDelete={() => removeItem(item.id)}
                variant="outlined"
                sx={{ justifyContent: 'flex-start' }}
              />
            ))}
          </Stack>
        </Paper>
      )}
    </Box>
  );
}