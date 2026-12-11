import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import 'material-symbols/outlined.css'
import './styles/tokens.css'
import './styles/ui-components.css'
import './index.css'
import { initTheme } from './styles/theme.ts'
import App from './App.tsx'
import { AuthProvider } from './auth/AuthProvider.tsx'

initTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
)
