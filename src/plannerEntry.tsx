import { StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Account } from './features/academic-ui/Account';
import App from './features/academic-ui/App';
import './features/academic-ui/styles.css';

const client = new QueryClient();
window.addEventListener('motion:expired', () => client.clear());

export function PlannerEntry({ page }: { page: 'login' | 'planner' }) {
  return <StrictMode>
    <QueryClientProvider client={client}>
      <Account page={page}><App /></Account>
    </QueryClientProvider>
  </StrictMode>;
}
