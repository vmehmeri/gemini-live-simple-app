'use client';

import { Box, useTheme } from '@mui/material';
import { motion } from 'framer-motion';

interface SpeakingAnimationProps {
  isActive: boolean;
  variant?: 'user' | 'assistant';
}

export function SpeakingAnimation({ isActive, variant = 'assistant' }: SpeakingAnimationProps) {
  const theme = useTheme();
  const barColor = variant === 'user' 
    ? theme.palette.primary.contrastText 
    : theme.palette.primary.main;

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
      {[0, 1, 2, 3, 4].map((index) => (
        <motion.div
          key={index}
          style={{
            width: '3px',
            backgroundColor: barColor,
            borderRadius: '2px',
          }}
          animate={{
            height: isActive ? [8, 20, 8] : 8,
          }}
          transition={{
            duration: 0.8,
            repeat: isActive ? Infinity : 0,
            delay: index * 0.1,
            ease: 'easeInOut',
          }}
        />
      ))}
    </Box>
  );
}