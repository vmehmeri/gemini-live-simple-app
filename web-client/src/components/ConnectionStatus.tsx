import { cn } from '@/lib/utils';
import { ConnectionStatus as Status } from '@/hooks/useWebSocket';

interface ConnectionStatusProps {
  status: Status;
}

export function ConnectionStatus({ status }: ConnectionStatusProps) {
  const statusConfig = {
    connecting: {
      label: 'Connecting...',
      className: 'bg-yellow-500/20 text-yellow-500 border-yellow-500/50',
      dotClassName: 'bg-yellow-500 animate-pulse',
    },
    connected: {
      label: 'Connected',
      className: 'bg-green-500/20 text-green-500 border-green-500/50',
      dotClassName: 'bg-green-500',
    },
    disconnected: {
      label: 'Disconnected',
      className: 'bg-gray-500/20 text-gray-500 border-gray-500/50',
      dotClassName: 'bg-gray-500',
    },
    error: {
      label: 'Error',
      className: 'bg-red-500/20 text-red-500 border-red-500/50',
      dotClassName: 'bg-red-500',
    },
  };

  const config = statusConfig[status];

  return (
    <div
      className={cn(
        'flex items-center gap-2 px-3 py-1.5 rounded-full border text-sm font-medium',
        config.className
      )}
    >
      <div className={cn('w-2 h-2 rounded-full', config.dotClassName)} />
      <span>{config.label}</span>
    </div>
  );
}