import { useState } from 'react';
import { Lock, LogIn, ShieldCheck, User } from 'lucide-react';
import { loginUser, type LoginResponse } from '../services/api';

interface LoginPageProps {
  onLoginSuccess: (session: LoginResponse) => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!username.trim() || !password.trim()) {
      setError('Please enter your Name and your USN (password).');
      return;
    }

    setLoading(true);
    try {
      const session = await loginUser(username.trim(), password.trim());
      onLoginSuccess(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F4F7] flex flex-col justify-center items-center px-4 py-10">
      <div className="w-full max-w-md rounded border border-[#D9DEE5] bg-white p-7 sm:p-8 shadow-sm">
        {/* Header Branding */}
        <div className="border-b border-[#D9DEE5] pb-5 text-center">
          <img
            src="/uipath-ajiet-logo.jpg"
            alt="UiPath Community AJIET"
            className="mx-auto h-16 w-16 rounded-full object-cover border border-[#D9DEE5] mb-3"
          />
          <div className="inline-flex items-center gap-2 rounded border border-[#F36F21]/40 bg-[#F36F21]/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#F36F21]">
            UiPath Community AJIET
          </div>
          <h1 className="mt-3 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171717]">
            RPA CHALLENGE ARENA
          </h1>
          <p className="mt-1 text-sm font-semibold text-[#0077C8]">
            Think Fast. Work Smart. Let Automation Win.
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5"
            >
              Name / Username
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
              <input
                id="login-username"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your full name"
                autoComplete="username"
                autoFocus
                className="w-full rounded border border-[#D9DEE5] bg-white pl-9 pr-4 py-2.5 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-bold uppercase tracking-wider text-neutral-600 mb-1.5"
            >
              Password (Your USN)
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="e.g., 4JK23CS014"
                autoComplete="current-password"
                className="w-full rounded border border-[#D9DEE5] bg-white pl-9 pr-4 py-2.5 text-sm text-[#171717] placeholder:text-neutral-400 focus:border-[#0077C8] focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="rounded border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#0077C8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0062A6] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            {loading ? 'Signing in...' : 'Enter Arena'}
          </button>
        </form>

        <div className="mt-5 rounded border border-[#D9DEE5] bg-[#F2F4F7] p-3.5 text-xs text-neutral-600 flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-[#0077C8] shrink-0 mt-0.5" />
          <span>
            Participants: enter your <strong>Name</strong> as Username and your <strong>USN</strong> (e.g., <code className="font-mono text-[#171717]">4JK23CS014</code>) as Password.
          </span>
        </div>
      </div>
    </div>
  );
}
