'use client';

import {
  Box,
  Card,
  CardContent,
  Typography,
  Link,
  Chip,
  Divider,
  Avatar,
} from '@mui/material';
import { Search as SearchIcon } from '@mui/icons-material';

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface GoogleSearchResultsProps {
  query?: string;
  results: SearchResult[];
}

export function GoogleSearchResults({ query, results }: GoogleSearchResultsProps) {
  if (!results || results.length === 0) {
    return null;
  }

  return (
    <Card elevation={2} sx={{ mt: 1, bgcolor: 'background.paper' }}>
      <CardContent sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <Avatar sx={{ width: 24, height: 24, bgcolor: 'primary.main' }}>
            <SearchIcon sx={{ fontSize: 16 }} />
          </Avatar>
          <Typography variant="subtitle2" color="primary">
            Google Search Results
          </Typography>
          {query && (
            <Chip
              label={`"${query}"`}
              size="small"
              variant="outlined"
              color="primary"
            />
          )}
        </Box>
        
        <Divider sx={{ mb: 2 }} />
        
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          {results.map((result, index) => (
            <Box key={index}>
              <Link
                href={result.url}
                target="_blank"
                rel="noopener noreferrer"
                underline="hover"
                sx={{
                  color: 'primary.main',
                  fontWeight: 500,
                  fontSize: '0.95rem',
                  display: 'block',
                  mb: 0.5,
                }}
              >
                {result.title}
              </Link>
              <Typography
                variant="caption"
                color="text.secondary"
                sx={{
                  display: 'block',
                  mb: 0.5,
                  fontFamily: 'monospace',
                  fontSize: '0.75rem',
                }}
              >
                {result.url}
              </Typography>
              <Typography
                variant="body2"
                color="text.secondary"
                sx={{ lineHeight: 1.4 }}
              >
                {result.snippet}
              </Typography>
              {index < results.length - 1 && <Divider sx={{ mt: 1.5 }} />}
            </Box>
          ))}
        </Box>
      </CardContent>
    </Card>
  );
}