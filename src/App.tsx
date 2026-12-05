import { NavLink, Route, Routes } from 'react-router-dom';
import {
  LayoutDashboard,
  ScanLine,
  Layers,
  CreditCard,
  ShieldCheck,
  Settings as SettingsIcon,
} from 'lucide-react';
import Dashboard from './pages/Dashboard';
import AddStatement from './pages/AddStatement';
import Plans from './pages/Plans';
import Cards from './pages/Cards';
import Guardian from './pages/Guardian';
import Settings from './pages/Settings';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/add', label: 'Add', icon: ScanLine },
  { to: '/plans', label: 'BNPL', icon: Layers },
  { to: '/cards', label: 'Cards', icon: CreditCard },
  { to: '/guardian', label: 'Guardian', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const cls = size === 'sm' ? 'h-7 w-7 rounded-lg' : 'h-8 w-8 rounded-lg';
  return (
    <div
      className={`${cls} bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-2xs`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4">
        <path d="M6 5v14h12" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16.5" cy="8.5" r="2.5" fill="currentColor" stroke="none" />
      </svg>
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-[#f7f8fa] text-slate-900 flex flex-col md:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200/80 bg-white">
        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-semibold text-[15px] tracking-tight text-slate-900">
              LaterLah
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
            SGD
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-0.5">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-50/90 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 ${
                      isActive ? 'text-teal-700' : 'text-slate-400'
                    }`}
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="px-5 py-4 border-t border-slate-100 text-[11px] leading-relaxed text-slate-400">
          LaterLah shows numbers, not financial advice.
        </div>
      </aside>

      {/* Mobile header */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between bg-white/95 backdrop-blur-sm border-b border-slate-200/80 px-4 h-13">
        <div className="flex items-center gap-2">
          <BrandMark size="sm" />
          <span className="font-semibold text-[15px] tracking-tight text-slate-900">LaterLah</span>
        </div>
        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
          SGD
        </span>
      </header>

      {/* Main content */}
      <div className="flex-1 md:pl-60 flex flex-col min-h-screen">
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 md:px-10 md:py-8 pb-24 md:pb-12">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/add" element={<AddStatement />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/cards" element={<Cards />} />
            <Route path="/guardian" element={<Guardian />} />
            <Route path="/settings" element={<Settings />} />
          </Routes>
        </main>
        <footer className="md:hidden text-center py-4 pb-20 text-[11px] text-slate-400 border-t border-slate-200/60">
          LaterLah shows numbers, not financial advice.
        </footer>
      </div>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur-sm border-t border-slate-200/90 grid grid-cols-6 h-16 px-1">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors ${
                isActive ? 'text-teal-700' : 'text-slate-400'
              }`
            }
          >
            <Icon className="h-[19px] w-[19px]" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
