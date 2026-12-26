import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { BrandMark } from '../components/layout/Navbar.tsx';
import { LiveScaledPreview } from '../components/preview/LiveScaledPreview.tsx';
import { getDefaultConfigForUnit } from '../core/units.ts';
import { useAuthStore } from '../store/authStore.ts';

export const LoginPage: React.FC = () => {
  const { login, loginDemo, loading, error, clearError } = useAuthStore();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const previewConfig = getDefaultConfigForUnit('ft');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch {
      // Error surfaced via authStore
    }
  };

  const handleDemo = async () => {
    try {
      await loginDemo();
      navigate('/dashboard');
    } catch {
      // Error surfaced via authStore
    }
  };

  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-2">
      {/* Left Auth Form */}
      <div className="flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-base font-bold text-slate-900">DraftSpace</span>
          </Link>
          <Link
            to="/"
            className="text-sm font-medium text-slate-600 hover:text-slate-900"
          >
            Back to home
          </Link>
        </div>

        <div className="mx-auto my-12 w-full max-w-md">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Sign in to your studio
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Access your saved floor plans, wall setups, and 3D layouts.
          </p>

          {error && (
            <div className="mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    clearError();
                    setEmail(e.target.value);
                  }}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => {
                    clearError();
                    setPassword(e.target.value);
                  }}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                  aria-label="Toggle password visibility"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-blue-600 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-medium text-slate-400">or</span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleDemo}
            className="w-full rounded-lg border border-slate-300 bg-white py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:opacity-60"
          >
            Continue with Demo Account
          </button>

          <p className="mt-6 text-center text-sm text-slate-600">
            New to DraftSpace?{' '}
            <Link
              to="/signup"
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Create an account
            </Link>
          </p>
        </div>

        <p className="text-xs text-slate-400">
          Demo credentials: demo@draftspace.app / demo1234
        </p>
      </div>

      {/* Right Blueprint Showcase */}
      <div className="hidden flex-col justify-center border-l border-slate-200 bg-white p-12 lg:flex">
        <div className="mx-auto w-full max-w-lg">
          <h2 className="text-lg font-bold text-slate-900">
            Scaled to your plot before you draw a single room
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Supports cm, inches, feet, and meters with inward boundary walls and
            live sunlight orientation.
          </p>
          <LiveScaledPreview config={previewConfig} className="mt-6 h-[420px]" />
        </div>
      </div>
    </div>
  );
};
