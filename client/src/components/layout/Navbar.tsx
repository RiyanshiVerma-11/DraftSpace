import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.ts';

export const BrandMark: React.FC<{ className?: string }> = ({
  className = 'h-8 w-8',
}) => (
  <svg
    viewBox="0 0 36 36"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2"
      y="2"
      width="32"
      height="32"
      rx="6"
      fill="#0F172A"
    />
    <path
      d="M9 10H27V26H19V18H9V10Z"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinejoin="miter"
    />
    <path
      d="M9 18V26H19"
      stroke="#60A5FA"
      strokeWidth="2.2"
      strokeLinecap="square"
    />
    <circle cx="24" cy="14" r="1.5" fill="#60A5FA" />
  </svg>
);

export const Navbar: React.FC = () => {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-900/[0.08] bg-white/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3">
          <BrandMark className="h-8 w-8 shrink-0" />
          <div className="flex flex-col leading-tight">
            <span className="text-[15px] font-bold tracking-tight text-slate-900">
              DraftSpace
            </span>
            <span className="text-[11px] font-medium text-slate-500">
              Architectural Floor Plan Studio
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-9 text-sm font-medium text-slate-600 md:flex">
          <a href="#features" className="transition hover:text-slate-900">
            Capabilities
          </a>
          <a href="#workflow" className="transition hover:text-slate-900">
            How it works
          </a>
          <a href="#templates" className="transition hover:text-slate-900">
            Starter plans
          </a>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <Link
                to="/dashboard"
                className="rounded-lg border border-slate-900/[0.1] bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 active:scale-[0.99]"
              >
                Open Workspace
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition hover:text-slate-900"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-900/[0.04] hover:text-slate-900"
              >
                Sign in
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 active:scale-[0.99]"
              >
                Start designing
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="rounded-lg p-2 text-slate-700 md:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium text-slate-700">
            <a
              href="#features"
              onClick={() => setMobileOpen(false)}
              className="py-1"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              onClick={() => setMobileOpen(false)}
              className="py-1"
            >
              How it works
            </a>
            <a
              href="#templates"
              onClick={() => setMobileOpen(false)}
              className="py-1"
            >
              Starter plans
            </a>
            <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3">
              {user ? (
                <Link
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg bg-blue-600 px-4 py-2.5 text-center font-semibold text-white"
                >
                  Open Workspace
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg border border-slate-200 px-4 py-2.5 text-center font-semibold text-slate-800"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg bg-blue-600 px-4 py-2.5 text-center font-semibold text-white"
                  >
                    Start designing
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
