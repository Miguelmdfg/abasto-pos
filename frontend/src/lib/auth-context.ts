import { createContext, useContext } from 'react';

export type UserRole = 'dueno' | 'cajero';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatarPath?: string | null;
};

export type AuthContextValue = {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<string | null>;
  loginDemo: (user: AuthUser) => void;
  updateAvatarPath: (path: string) => Promise<string | null>;
  logout: () => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
