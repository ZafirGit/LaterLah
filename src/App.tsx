import { NavLink, Route, Routes } from 'react-router-dom';
import {
  LayoutDashboard,
  ScanLine,
  Layers,
  CreditCard,
  ShieldCheck,
  Settings as SettingsIcon,
} from 'lucide-react';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/add', label: 'Add', icon: ScanLine },
  { to: '/plans', label: 'BNPL', icon: Layers },
  { to: '/cards', label: 'Cards', icon: CreditCard },
  { to: '/guardian', label: 'Guardian', icon: ShieldCheck },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <p className="text-sm text-slate-500">
          LaterLah is live on Cloud Run. Features are rolling out milestone by milestone.
        </p>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col md:flex-row">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 border-r border-slate-200 bg-white">
        <div className="flex items-center gap-2.5 px-6 h-16 border-b border-slate-100">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white font-bold text-lg shadow-xs">
            L
          </div>
          <div>
            <div className="font-bold text-slate-900 leading-tight">LaterLah</div>
            <div className="text-xs text-slate-500">BNPL &amp; Card Tracker</div>
          </div>
        </div>
        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-teal-50 text-teal-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              <Icon className="h-5 w-5 shrink-0" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-slate-100 text-xs text-slate-500">
          LaterLah shows numbers, not financial advice.
        </div>
      </aside>

      {/* Mobile header */}
      <header className="md:hidden sticky top-0 z-20 flex items-center justify-between bg-white/95 backdrop-blur border-b border-slate-200 px-4 h-14">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white font-bold">
            L
          </div>
          <span className="font-bold text-slate-900">LaterLah</span>
        </div>
        <span className="text-xs font-medium text-teal-700 bg-teal-50 px-2.5 py-1 rounded-full">
          SGD
        </span>
      </header>

      {/* Main content */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen">
        <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6 md:px-8 md:py-8 pb-24 md:pb-10">
          <Routes>
            <Route
              path="/"
              element={
                <PlaceholderPage
                  title="Dashboard"
                  description="Your BNPL plans and credit card bills in one place."
                />
              }
            />
            <Route
              path="/add"
              element={
                <PlaceholderPage
                  title="Add statement"
                  description="Paste or upload a BNPL or credit card statement screenshot."
                />
              }
            />
            <Route
              path="/plans"
              element={
                <PlaceholderPage
                  title="BNPL plans"
                  description="Track all active instalment plans across providers."
                />
              }
            />
            <Route
              path="/cards"
              element={
                <PlaceholderPage
                  title="Credit cards"
                  description="Keep on top of statement balances, minimums, and due dates."
                />
              }
            />
            <Route
              path="/guardian"
              element={
                <PlaceholderPage
                  title="Checkout Guardian"
                  description="Ask what happens if you buy an item before tapping checkout."
                />
              }
            />
            <Route
              path="/settings"
              element={
                <PlaceholderPage
                  title="Settings"
                  description="Income, payday, BNPL cap, and exports."
                />
              }
            />
          </Routes>
        </main>
        <footer className="hidden md:block text-center py-4 text-xs text-slate-400 border-t border-slate-200/70">
          LaterLah shows numbers, not financial advice.
        </footer>
      </div>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 grid grid-cols-6 h-16 px-1">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                isActive ? 'text-teal-700' : 'text-slate-500'
              }`
            }
          >
            <Icon className="h-5 w-5" />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
