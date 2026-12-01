import { ErrorBoundary } from './components/ErrorBoundary';
import { CampusGame } from './hooks/CampusGame';

export default function App() {
  return (
    <ErrorBoundary>
      <CampusGame />
    </ErrorBoundary>
  );
}
