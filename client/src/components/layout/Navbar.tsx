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
    <rect x="2" y="2" width="32" height="32" rx="4" fill="#161616" />
    <path
      d="M9 10H27V26H19V18H9V10Z"
      stroke="#FAF9F6"
      strokeWidth="2"
      strokeLinejoin="miter"
    />
    <path
      d="M9 18V26H19"
      stroke="#C8553D"
      strokeWidth="2"
      strokeLinecap="square"
    />
    <circle cx="23.5" cy="14" r="1.5" fill="#C8553D" />
  </svg>
);

export const Navbar: React.FC = () => {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[#161616]/10 bg-[#F5F2EB]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-3">
          <BrandMark className="h-8 w-8 shrink-0" />
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-[#161616]">
              DraftSpace
            </span>
            <span className="font-mono-tabular rounded-xs border border-[#161616]/15 bg-white/70 px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#4A4945]">
              STUDIO
            </span>
          </div>
        </Link>

        <nav className="hidden items-center gap-8 text-sm font-medium text-[#4A4945] md:flex">
          <a href="#features" className="transition hover:text-[#161616]">
            Capabilities
          </a>
          <a href="#workflow" className="transition hover:text-[#161616]">
            Workflow
          </a>
          <a href="#templates" className="transition hover:text-[#161616]">
            Starter Plans
          </a>
          <a href="#exports" className="transition hover:text-[#161616]">
            Exports
          </a>
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
              <Link
                to="/dashboard"
                className="group inline-flex items-center gap-2 rounded-sm bg-[#161616] px-4 py-2 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#2a2927]"
              >
                <span>Open Workspace</span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8553D] transition-transform group-hover:scale-125" />
              </Link>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('/');
                }}
                className="px-2.5 py-2 text-sm font-medium text-[#4A4945] transition hover:text-[#161616]"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-sm px-3 py-2 text-sm font-medium text-[#4A4945] transition hover:bg-[#161616]/[0.05] hover:text-[#161616]"
              >
                Sign in
              </Link>
              <Link
                to="/signup"
                className="group inline-flex items-center gap-2 rounded-sm bg-[#161616] px-4 py-2 text-sm font-medium text-[#FAF9F6] transition hover:bg-[#272624]"
              >
                <span>Launch Studio</span>
                <span className="h-1.5 w-1.5 rounded-full bg-[#C8553D] transition-transform group-hover:scale-125" />
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          className="rounded-sm p-2 text-[#161616] md:hidden"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" strokeWidth={1.5} />
          ) : (
            <Menu className="h-5 w-5" strokeWidth={1.5} />
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-[#161616]/10 bg-[#F5F2EB] px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm font-medium text-[#4A4945]">
            <a
              href="#features"
              onClick={() => setMobileOpen(false)}
              className="py-1 hover:text-[#161616]"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              onClick={() => setMobileOpen(false)}
              className="py-1 hover:text-[#161616]"
            >
              Workflow
            </a>
            <a
              href="#templates"
              onClick={() => setMobileOpen(false)}
              className="py-1 hover:text-[#161616]"
            >
              Starter Plans
            </a>
            <a
              href="#exports"
              onClick={() => setMobileOpen(false)}
              className="py-1 hover:text-[#161616]"
            >
              Exports
            </a>
            <div className="mt-2 flex flex-col gap-2 border-t border-[#161616]/10 pt-3">
              {user ? (
                <Link
                  to="/dashboard"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-sm bg-[#161616] px-4 py-2.5 text-center font-medium text-[#FAF9F6]"
                >
                  Open Workspace
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-sm border border-[#161616]/15 bg-white px-4 py-2.5 text-center font-medium text-[#161616]"
                  >
                    Sign in
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-sm bg-[#161616] px-4 py-2.5 text-center font-medium text-[#FAF9F6]"
                  >
                    Launch Studio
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
